// Spec 095 FR-014: the database's read-only refusal, spotted once in the client's fetch, opens the
// paywall instead of each screen's "couldn't save" toast.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { noteReadOnly, onReadOnly, QUIET_MS, readOnlyRecently, watchReadOnly } from './read-only';

const answer = (status: number, body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status }));
let stop: (() => void) | null = null;
afterEach(() => stop?.());

describe('watchReadOnly', () => {
  it("tells listeners when the database refuses a write for a read-only family, and passes the answer on unchanged", async () => {
    const heard = vi.fn();
    stop = onReadOnly(heard);
    const base = answer(403, { code: '42501', hint: 'read_only', message: 'read_only' });
    const res = await watchReadOnly(base as unknown as typeof fetch)('http://api/rest/v1/grocery_items', { method: 'POST' });
    expect(heard).toHaveBeenCalledOnce();
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ hint: 'read_only' });
  });

  it('ignores other refusals, other answers and other services', async () => {
    const heard = vi.fn();
    stop = onReadOnly(heard);
    await watchReadOnly(answer(403, { code: '42501', hint: 'ai_not_allowed' }) as unknown as typeof fetch)('http://api/rest/v1/recipes');
    await watchReadOnly(answer(400, { hint: 'read_only' }) as unknown as typeof fetch)('http://api/rest/v1/recipes');
    await watchReadOnly(answer(403, { hint: 'read_only' }) as unknown as typeof fetch)('http://api/functions/v1/app-store/verify');
    await watchReadOnly(vi.fn(async () => new Response('not json', { status: 403 })) as unknown as typeof fetch)('http://api/rest/v1/recipes');
    expect(heard).not.toHaveBeenCalled();
  });
});

describe('readOnlyRecently', () => {
  it("is true just after a refusal, so the screen's failure toast stays quiet", () => {
    noteReadOnly(1000);
    expect(readOnlyRecently(1000 + QUIET_MS - 1)).toBe(true);
    expect(readOnlyRecently(1000 + QUIET_MS)).toBe(false);
  });
});
