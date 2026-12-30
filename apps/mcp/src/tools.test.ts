import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { QuantityError } from '@cocon/quantity';
import { callTool, defineTool, errorSentence, inputSentence, listing, notAllowedSentence, READ_ONLY_SENTENCE, ToolError, type ToolContext } from './tools.js';
import { nextUtcMidnight, rateLimit } from './rate-limit.js';
import { scrubbedError, type ErrorDetails } from './analytics.js';

const echo = defineTool({
  name: 'echo_things',
  title: 'Echo',
  description: 'Echoes.',
  access: 'read',
  input: z.strictObject({ name: z.string().min(1), unit: z.enum(['g', 'ml'], { error: "Unknown unit. Use g or ml." }).optional() }),
  run: async (args) => ({ said: args.name }),
});
const remove = defineTool({ name: 'remove_thing', title: 'Remove', description: 'Removes.', access: 'delete', input: z.strictObject({}), run: async () => ({}) });

const tick = defineTool({ name: 'tick_thing', title: 'Tick', description: 'Ticks.', access: 'write', needs: 'groceries', input: z.strictObject({}), run: vi.fn(async () => ({ ticked: true })) });

/** `allowed`: what the database's ai_allowed answers (spec 024). */
function context(allowed = true): ToolContext & { track: ReturnType<typeof vi.fn>; rpc: ReturnType<typeof vi.fn>; lines: string[]; errors: ErrorDetails[] } {
  const track = vi.fn();
  const rpc = vi.fn(async () => ({ data: allowed, error: null }));
  const lines: string[] = [];
  const errors: ErrorDetails[] = [];
  return {
    db: { rpc } as unknown as ToolContext['db'],
    userId: 'u',
    familyId: 'f',
    assistant: 'claude',
    appUrl: 'https://app',
    tracker: { track, identify: vi.fn(), reset: vi.fn(), register: vi.fn(), pause: vi.fn() },
    env: 'staging',
    log: (line) => lines.push(line),
    onError: (details) => errors.push(details),
    track,
    rpc,
    lines,
    errors,
  };
}

/** A recipe name no log line or error report may ever contain (spec 091 SC-005). */
const CANARY = 'Grandma Odette’s secret onion tart';

describe('listing', () => {
  it('describes each tool’s input as JSON Schema, with hints from its access', () => {
    const [read, del] = listing([echo, remove]);
    expect(read).toMatchObject({ name: 'echo_things', inputSchema: { type: 'object', required: ['name'] }, annotations: { readOnlyHint: true, destructiveHint: false } });
    expect(del?.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: true });
  });
});

describe('errors read as one plain sentence (spec 023 Warnings and errors)', () => {
  const issue = (args: unknown) => inputSentence(echo.input.safeParse(args).error as z.ZodError);

  it('names a missing field', () => {
    expect(issue({})).toBe('name is missing. Add it and try again.');
  });

  it('uses the field’s own message when it has one', () => {
    expect(issue({ name: 'x', unit: 'cupz' })).toBe('unit: Unknown unit. Use g or ml.');
  });

  it('says what to remove for an unknown field', () => {
    expect(issue({ name: 'x', colour: 'red' })).toBe("Remove colour: it isn't something Our Cocon stores.");
  });

  it('keeps tool errors as written and hides internal ones', () => {
    expect(errorSentence(new ToolError('Pick one.'))).toBe('Pick one.');
    expect(errorSentence(new QuantityError('invalid_quantity', 'Amount must be a number'))).toBe('Amount must be a number. Check the amounts and units and try again.');
    // Spec 112: a followed list's titles are its maker's.
    expect(errorSentence({ code: 'P0001', message: 'list_followed' })).toContain('its name and what’s in it change only when its maker changes them');
    expect(errorSentence(new Error('relation "recipes" does not exist'))).toBe("Something went wrong on Our Cocon's side. Try again in a moment.");
  });
});

describe('callTool', () => {
  it('answers with JSON and records the call, never its input (mcp_tool_called)', async () => {
    const ctx = context();
    const result = await callTool(echo, { name: 'Ratatouille' }, ctx);
    expect(result.structuredContent).toEqual({ said: 'Ratatouille' });
    expect(ctx.track).toHaveBeenCalledWith('mcp_tool_called', { tool: 'echo_things', assistant: 'claude', ok: true, duration_ms: expect.any(Number) });
  });

  it('returns a failure as an error the assistant can read, recorded as not ok', async () => {
    const ctx = context();
    const result = await callTool(echo, { name: '' }, ctx);
    expect(result.isError).toBe(true);
    expect(result.content).toEqual([{ type: 'text', text: 'name: Too small: expected string to have >=1 characters.' }]);
    expect(ctx.track).toHaveBeenCalledWith('mcp_tool_called', { tool: 'echo_things', assistant: 'claude', ok: false, duration_ms: expect.any(Number) });
  });
});

describe('one log line per call (spec 091 FR-002)', () => {
  it('says who, which tool, how long and whether it worked, as JSON', async () => {
    const ctx = context();
    await callTool(echo, { name: CANARY }, ctx);
    expect(ctx.lines).toHaveLength(1);
    expect(JSON.parse(ctx.lines[0] ?? '')).toEqual({
      time: expect.stringMatching(/^\d{4}-\d\d-\d\dT/),
      env: 'staging',
      user: 'u',
      family: 'f',
      assistant: 'claude',
      tool: 'echo_things',
      duration_ms: expect.any(Number),
      ok: true,
    });
  });

  it('gives a failure’s code or class, never its input or message', async () => {
    const ctx = context();
    await callTool(echo, { name: '' }, ctx);
    expect(JSON.parse(ctx.lines[0] ?? '')).toMatchObject({ ok: false, code: 'ZodError' });
    expect(ctx.errors).toEqual([]);
  });

  it('SC-005: an unexpected database error is logged and tracked by code alone', async () => {
    const ctx = context();
    const broken = defineTool({
      name: 'save_thing',
      title: 'Save',
      description: 'Saves.',
      access: 'write',
      input: z.strictObject({ name: z.string() }),
      run: async (args) => {
        throw Object.assign(new Error(`duplicate key: (name)=(${args.name})`), { code: '23505', details: `Key (name)=(${args.name}) exists.` });
      },
    });
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const result = await callTool(broken, { name: CANARY }, ctx);
    const printed = [...log.mock.calls, ...err.mock.calls].flat().map(String).join('\n');
    log.mockRestore();
    err.mockRestore();

    expect(result.isError).toBe(true);
    expect(JSON.parse(ctx.lines[0] ?? '')).toMatchObject({ tool: 'save_thing', ok: false, code: '23505' });
    expect(ctx.errors).toEqual([{ tool: 'save_thing', name: 'Error', code: '23505' }]);
    const sent = scrubbedError(ctx.errors[0] as ErrorDetails);
    expect(`${sent.name} ${sent.message} ${sent.stack ?? ''}`).toBe('Error save_thing failed (23505) Error: save_thing failed (23505)');
    for (const text of [...ctx.lines, JSON.stringify(ctx.errors), printed, JSON.stringify(ctx.track.mock.calls)]) expect(text).not.toContain('Odette');
  });
});

describe('permissions (spec 024 FR-002)', () => {
  it('asks the database before a tool that needs one runs', async () => {
    const ctx = context(true);
    const result = await callTool(tick, {}, ctx);
    expect(ctx.rpc).toHaveBeenCalledWith('ai_allowed', { permission: 'groceries' });
    expect(result.structuredContent).toEqual({ ticked: true });
  });

  it('Not allowed: a polite refusal the assistant can relay, tracked as not ok, and the tool never runs', async () => {
    const ctx = context(false);
    vi.mocked(tick.run).mockClear();
    const result = await callTool(tick, {}, ctx);
    expect(result).toMatchObject({ isError: true, content: [{ type: 'text', text: 'This member hasn’t allowed AI to change the grocery list. They can change it in Menu › AI assistants.' }] });
    expect(tick.run).not.toHaveBeenCalled();
    expect(ctx.track).toHaveBeenCalledWith('mcp_tool_called', { tool: 'tick_thing', assistant: 'claude', ok: false, duration_ms: expect.any(Number) });
  });

  it('reads tools without a permission straight away', async () => {
    const ctx = context(false);
    await callTool(echo, { name: 'x' }, ctx);
    expect(ctx.rpc).not.toHaveBeenCalled();
  });

  it('turns the database’s own refusal into the same sentence', () => {
    expect(errorSentence({ code: '42501', hint: 'ai_not_allowed', message: 'recipes_delete' })).toBe(notAllowedSentence('recipes_delete'));
    expect(notAllowedSentence('recipes_edit')).toBe('This member hasn’t allowed AI to create or edit recipes. They can change it in Menu › AI assistants.');
    // Spec 044 Warnings and errors.
    expect(errorSentence({ code: '42501', hint: 'ai_not_allowed', message: 'events' })).toBe('This member hasn’t allowed AI to change the calendar. They can change it in Menu › AI assistants.');
    expect(errorSentence({ code: '42501', message: 'permission denied for table recipes' })).toBe("Something went wrong on Our Cocon's side. Try again in a moment.");
  });

  it('spec 095: a read-only family gets the subscribe sentence, counted as a paywall shown, not as an error', async () => {
    const refusal = { code: '42501', hint: 'read_only', message: 'read_only' };
    expect(errorSentence(refusal)).toBe("Your Cocon's free period has ended. Subscribe in the Our Cocon iPhone app to keep adding things.");
    const ctx = context();
    const failing = { ...echo, run: async () => Promise.reject(refusal) };
    const result = await callTool(failing, { name: 'x' }, ctx);
    expect(result).toMatchObject({ isError: true, content: [{ text: READ_ONLY_SENTENCE }] });
    expect(ctx.track).toHaveBeenCalledWith('paywall_viewed', { source: 'assistant' });
    expect(ctx.errors).toEqual([]);
  });
});

describe('rateLimit', () => {
  it('allows the limit per window, then refuses until the next one', () => {
    const limit = rateLimit(2, 1000);
    expect([limit.take('a', 0), limit.take('a', 1), limit.take('a', 2), limit.take('b', 2)]).toEqual([true, true, false, true]);
    expect(limit.take('a', 1000)).toBe(true);
  });

  it('a daily limit resets for everyone at midnight UTC (spec 091 FR-004)', () => {
    const late = Date.UTC(2026, 11, 3, 23, 59);
    expect(nextUtcMidnight(late)).toBe(Date.UTC(2026, 11, 4));
    const daily = rateLimit(2, 86_400_000, 10, nextUtcMidnight);
    expect([daily.take('a', late), daily.take('a', late + 1), daily.take('a', late + 2)]).toEqual([true, true, false]);
    expect(daily.take('a', Date.UTC(2026, 11, 4))).toBe(true);
  });

  it('never keeps more keys than it may, and a flood of new ones never locks a caller out', () => {
    const limit = rateLimit(1, 1000, 2);
    expect([limit.take('a', 0), limit.take('b', 0), limit.take('c', 0)]).toEqual([true, true, true]);
    // 'a' was dropped to make room, so it starts afresh; 'c' is still counted.
    expect([limit.take('a', 1), limit.take('c', 1)]).toEqual([true, false]);
  });
});
