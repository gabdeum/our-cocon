import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { AddressInfo } from 'node:net';
import { z } from 'zod';
import { createTracker } from '@cocon/schemas';
import type { McpAnalytics } from './analytics.js';
import { loadConfig } from './config.js';
import { createHttpServer, DAILY_LIMIT_SENTENCE } from './server.js';
import { defineTool, type Module, type ToolContext } from './tools.js';

// Spec 091 FR-004: 2,000 tool calls a member a UTC day (3 here), beside the per-minute limit (5 here).
const config = loadConfig({
  COCON_ENV: 'staging',
  SUPABASE_URL: 'https://api-staging.ourcocon.com',
  SUPABASE_ANON_KEY: 'anon',
  APP_URL: 'https://app-staging.ourcocon.com',
  MCP_URL: 'https://mcp-staging.ourcocon.com',
});
const userId = '00000000-0000-4000-8000-00000000000a';
const familyId = '00000000-0000-4000-8000-00000000000f';
const token = `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ sub: 'u', client_id: 'c0ffee00-0000-4000-8000-000000000001' })).toString('base64url')}.signature-part`;
const supabase = vi.fn(async () => new Response(JSON.stringify({ id: userId }), { status: 200 }));

const captured: [string, Record<string, unknown>][] = [];
const tracker = () => createTracker({ capture: (event, properties) => captured.push([event, properties ?? {}]), identify: () => undefined, group: () => undefined, reset: () => undefined });
const captureError = vi.fn();
const analytics: McpAnalytics = { forCaller: tracker, forFeed: () => createTracker(null), captureError, shutdown: async () => undefined };
const lines: string[] = [];

const echo = defineTool({ name: 'echo_things', title: 'Echo', description: 'Echoes.', access: 'read', input: z.strictObject({ name: z.string() }), run: async (a) => ({ said: a.name }) });
const module: Module = { name: 'test', instructions: 'Test.', tools: [echo] };
const context = vi.fn(
  async (): Promise<ToolContext> => ({ db: {} as ToolContext['db'], userId, familyId, assistant: 'gemini', appUrl: config.appUrl, tracker: tracker(), env: 'staging' }),
);
const server = createHttpServer(config, {
  fetch: supabase as unknown as typeof fetch,
  modules: [module],
  analytics,
  touch: async () => undefined,
  hemisphere: async () => 'northern',
  assistant: async () => 'gemini',
  context,
  log: (line) => lines.push(line),
  limits: { minute: 5, day: 3 },
});
let base = '';

beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

const post = (body: unknown) =>
  fetch(`${base}/mcp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
/** One tools/call; the tool's answer as the assistant reads it. */
async function call(id: number): Promise<{ status: number; text?: string; isError?: boolean }> {
  const res = await post({ jsonrpc: '2.0', id, method: 'tools/call', params: { name: 'echo_things', arguments: { name: 'Leek soup' } } });
  if (res.status !== 200) return { status: res.status };
  const body = await res.text();
  const data = body.split('\n').find((l) => l.startsWith('data: '));
  const message = JSON.parse(data ? data.slice(6) : body) as { result: { content: { text: string }[]; isError?: boolean } };
  return { status: 200, text: message.result.content[0]?.text, isError: message.result.isError };
}

describe('member limits (spec 091 FR-004)', () => {
  it('past the daily limit, a call is a tool error the assistant reads, not an HTTP 429', async () => {
    for (const id of [1, 2, 3]) expect(await call(id)).toEqual({ status: 200, text: '{"said":"Leek soup"}' });
    expect(await call(4)).toEqual({ status: 200, text: DAILY_LIMIT_SENTENCE, isError: true });
    expect(DAILY_LIMIT_SENTENCE).toBe("You've reached today's limit for AI assistants. It resets at midnight UTC.");
    await vi.waitFor(() => expect(captured).toContainEqual(['mcp_rate_limited', { assistant: 'gemini', scope: 'day' }]));
    // Refused before any database call (no context read), logged, and not an error to track.
    expect(context).toHaveBeenCalledTimes(3);
    expect(JSON.parse(lines.at(-1) ?? '')).toMatchObject({ tool: 'echo_things', ok: false, code: 'daily_limit' });
    expect(captureError).not.toHaveBeenCalled();
  });

  it('past the minute limit, it stays an HTTP 429, tracked once a minute', async () => {
    // Still past the daily limit: refused again, but tracked once a minute only.
    expect(await call(5)).toEqual({ status: 200, text: DAILY_LIMIT_SENTENCE, isError: true });
    const before = captured.filter(([e]) => e === 'mcp_rate_limited').length;
    expect(before).toBe(1);
    expect([(await call(6)).status, (await call(7)).status]).toEqual([429, 429]);
    await vi.waitFor(() => expect(captured.filter(([e]) => e === 'mcp_rate_limited')).toHaveLength(before + 1));
    expect(captured.at(-1)).toEqual(['mcp_rate_limited', { assistant: 'gemini', scope: 'minute' }]);
  });
});

describe('a call that fails before its tool runs', () => {
  it('is logged and goes to error tracking by class and code', async () => {
    const limited = createHttpServer(config, {
      fetch: supabase as unknown as typeof fetch,
      modules: [module],
      analytics,
      touch: async () => undefined,
      hemisphere: async () => 'northern',
      context: async () => {
        throw Object.assign(new Error('Leek soup row broke'), { code: 'PGRST301' });
      },
      log: (line) => lines.push(line),
    });
    await new Promise<void>((resolve) => limited.listen(0, resolve));
    const res = await fetch(`http://127.0.0.1:${(limited.address() as AddressInfo).port}/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${token}` },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'echo_things', arguments: { name: 'Leek soup' } } }),
    });
    expect(await res.text()).toContain("Something went wrong on Our Cocon's side");
    await new Promise<void>((resolve) => limited.close(() => resolve()));
    expect(captureError).toHaveBeenCalledWith(userId, { tool: 'echo_things', name: 'Error', code: 'PGRST301' });
    expect(JSON.parse(lines.at(-1) ?? '')).toMatchObject({ tool: 'echo_things', ok: false, code: 'PGRST301', family: null });
    expect(lines.join('\n')).not.toContain('Leek');
  });
});

describe('a request that fails in the HTTP handler', () => {
  it('answers 500 and goes to error tracking without its message', async () => {
    const broken = createHttpServer(config, {
      fetch: supabase as unknown as typeof fetch,
      modules: [module],
      analytics,
      touch: async () => undefined,
      hemisphere: async () => {
        throw Object.assign(new TypeError('Leek soup broke the seasons'), { code: 'ECONNRESET' });
      },
      log: (line) => lines.push(line),
    });
    await new Promise<void>((resolve) => broken.listen(0, resolve));
    captureError.mockClear();
    const res = await fetch(`http://127.0.0.1:${(broken.address() as AddressInfo).port}/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${token}` },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    expect([res.status, await res.json()]).toEqual([500, { error: 'Internal error' }]);
    await new Promise<void>((resolve) => broken.close(() => resolve()));
    expect(captureError).toHaveBeenCalledWith(userId, { tool: null, name: 'TypeError', code: 'ECONNRESET' });
    expect(JSON.stringify(captureError.mock.calls)).not.toContain('Leek');
  });
});
