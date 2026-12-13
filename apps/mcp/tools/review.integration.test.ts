// Spec 093 against local Supabase: a reviewer signs in with their password, connects an assistant,
// and after a reset `list_events` shows the 12 plans of the next 14 days and `list_reminders` one
// overdue (SC-003). Their token says `review`, and nothing goes to the tracker (SC-004). After a second
// reset their assistant still works (grants aren't touched). Someone else's password still never works.
import { randomInt, randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { Db } from '@cocon/data';
import { createTracker, type Database } from '@cocon/schemas';
import { loadConfig } from '../src/config.js';
import { createHttpServer } from '../src/server.js';
import { adminClient, claimsOf, connectAssistant, localSupabase } from '../test/local.js';

const local = localSupabase();
if (!local && process.env.CI) throw new Error('Local Supabase must be running in CI for the MCP integration test');
if (!local) console.warn('review.integration.test.ts skipped: local Supabase is not running (pnpm dev starts it).');

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- tool results are checked field by field
type Result = Record<string, any>;

describe.skipIf(!local)('a reviewer and their assistant against local Supabase', () => {
  const { url, anonKey, serviceKey } = local ?? { url: '', anonKey: '', serviceKey: '' };
  const admin = adminClient(url, serviceKey);
  const run = randomUUID().slice(0, 8);
  // reset_review_family takes letters only; the test's own platform name, so it never meets the real ones.
  const platform = `t${Array.from({ length: 10 }, () => String.fromCharCode(97 + randomInt(26))).join('')}`;
  const password = `review-test-${run}-password`;
  const userIds: string[] = [];
  const captured: string[] = [];
  const analytics = {
    forFeed: () => createTracker(null),
    forCaller: () => createTracker({ capture: (event) => captured.push(event), identify: () => undefined, group: () => undefined, reset: () => undefined }),
    captureError: () => captured.push('error'),
    shutdown: async () => undefined,
  };
  const server = createHttpServer(loadConfig({ SUPABASE_URL: url, SUPABASE_ANON_KEY: anonKey, APP_URL: 'http://localhost:8081' }), { analytics });
  let owner = '';
  let alex = '';
  let familyId = '';
  let token = '';
  let mcp: Client;

  const reset = async () => {
    const { data, error } = await admin.rpc('reset_review_family', { p_platform: platform, p_owner: owner, p_alex: alex });
    if (error) throw error;
    familyId = data;
  };
  const account = async (email: string, withPassword: boolean) => {
    const made = await admin.auth.admin.createUser({ email, email_confirm: true, app_metadata: { review: true }, ...(withPassword ? { password } : {}) });
    if (made.error) throw made.error;
    userIds.push(made.data.user.id);
    return made.data.user.id;
  };
  const call = async (name: string, args: Record<string, unknown> = {}): Promise<Result> => {
    const result = await mcp.callTool({ name, arguments: args });
    const text = (result.content as { type: string; text: string }[])[0]?.text ?? '';
    if (result.isError) throw new Error(text);
    return JSON.parse(text) as Result;
  };
  const days = async () => {
    const { today } = await call('list_members');
    const end = new Date(`${today as string}T12:00:00Z`);
    end.setUTCDate(end.getUTCDate() + 13);
    return { from: today as string, to: end.toISOString().slice(0, 10) };
  };

  beforeAll(async () => {
    owner = await account(`review-${platform}@ourcocon.com`, true);
    alex = await account(`review-${platform}-alex@ourcocon.com`, false);
    await reset();
    const camille = createClient<Database>(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } }) as Db;
    const signedIn = await camille.auth.signInWithPassword({ email: `review-${platform}@ourcocon.com`, password });
    if (signedIn.error) throw signedIn.error;
    expect(claimsOf(signedIn.data.session.access_token).review).toBe(true);
    await new Promise<void>((resolve) => server.listen(0, resolve));
    ({ token } = await connectAssistant(url, camille));
    mcp = new Client({ name: 'test', version: '1' });
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    await mcp.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { authorization: `Bearer ${token}` } } }));
  });

  afterAll(async () => {
    await mcp?.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    if (familyId) await admin.from('families').delete().eq('id', familyId);
    for (const id of userIds) await admin.auth.admin.deleteUser(id);
  });

  it('gives the assistant a review token', () => {
    expect(claimsOf(token).review).toBe(true);
  });

  it('lists the 12 plans of the next 14 days and one overdue reminder (SC-003)', async () => {
    const { events } = await call('list_events', await days());
    expect(new Set((events as Result[]).map((e) => e.id)).size).toBe(12);
    const { reminders } = await call('list_reminders', { section: 'overdue' });
    expect(reminders).toHaveLength(1);
  });

  it('sends nothing to the tracker for a reviewer (SC-004)', () => {
    expect(captured).toEqual([]);
  });

  it('puts back what the reviewer changed, and their assistant still works', async () => {
    const { events } = await call('list_events', await days());
    await call('delete_event', { id: (events as Result[]).find((e) => !e.repeats)?.id ?? (events as Result[])[0]?.id });
    await reset();
    const after = await call('list_events', await days());
    expect(new Set((after.events as Result[]).map((e) => e.id)).size).toBe(12);
  });

  it('still refuses a password for an account that isn’t a review account (SC-002)', async () => {
    const email = `review-not-${run}@example.com`;
    const made = await admin.auth.admin.createUser({ email, email_confirm: true, password });
    if (made.error) throw made.error;
    userIds.push(made.data.user.id);
    const attempt = await createClient(url, anonKey, { auth: { persistSession: false } }).auth.signInWithPassword({ email, password });
    expect(attempt.data.session).toBeNull();
  });
});
