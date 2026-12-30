// Spec 117 FR-006: a guest's change through the endpoint, and what each answer means to the page.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { editSharedList } from './shared-list';

const token = 'c'.repeat(43);
const guest = '11111111-1111-4111-8111-111111111111';
const line = { op: 'add_line', line: 'Hooks' } as const;
const at = (fetch: unknown) => ({ supabaseUrl: 'https://api.example.com/', anonKey: 'anon', fetch: fetch as typeof globalThis.fetch });
const answers = (status: number, body: unknown) => vi.fn(async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }));

afterEach(() => vi.unstubAllGlobals());

describe('editSharedList', () => {
  it('sends the change with the link and this browser’s id', async () => {
    const fetch = answers(200, { status: 'ok' });
    expect(await editSharedList(token, guest, line, at(fetch))).toBe('ok');
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.example.com/functions/v1/shared-list');
    expect(JSON.parse(String(init.body))).toEqual({ token, guest, ...line });
  });

  it('tells each answer apart', async () => {
    for (const [status, body, result] of [
      [200, { status: 'moved' }, 'moved'],
      [403, { status: 'read_only' }, 'read_only'],
      [404, { status: 'not_shared' }, 'not_shared'],
      [404, 'no such function', 'failed'],
      [429, { status: 'too_many' }, 'too_many'],
      [410, { status: 'gone' }, 'gone'],
      [409, { status: 'full' }, 'full'],
      // The web server's own refusal.
      [413, '', 'too_long'],
      [500, { status: 'error' }, 'failed'],
    ] as const)
      expect(await editSharedList(token, guest, line, at(answers(status, body)))).toBe(result);
  });

  it('says offline only when the browser is', async () => {
    const down = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    expect(await editSharedList(token, guest, line, at(down))).toBe('failed');
    vi.stubGlobal('navigator', { onLine: false });
    expect(await editSharedList(token, guest, line, at(down))).toBe('offline');
  });

  it('sends nothing the app’s own rules refuse', async () => {
    const fetch = answers(200, { status: 'ok' });
    expect(await editSharedList(token, guest, { op: 'add_line', line: ' ' }, at(fetch))).toBe('failed');
    expect(await editSharedList(token, null, line, at(fetch))).toBe('failed');
    expect(fetch).not.toHaveBeenCalled();
  });
});
