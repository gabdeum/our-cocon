import { describe, expect, it, vi } from 'vitest';
import { handle, type Deps } from '../../supabase/functions/shared-list/handler';

// Spec 106: the list share endpoint (supabase/functions/shared-list), with a fake database.
const token = 'a'.repeat(43);
const guest = '11111111-1111-4111-8111-111111111111';
const version = '0123456789abcdef0123456789abcdef';
const list = { type: 'classic', name: 'Weekend jobs', shared_by: ['Gabriel', 'Eva'], can_edit: true, duration: 'none', expires_at: null, body: '- [ ] Gutters', version };

type Answer = Awaited<ReturnType<Deps['rpc']>>;
function deps(answers: Record<string, Answer> = {}): Deps & { rpc: ReturnType<typeof vi.fn>; track: ReturnType<typeof vi.fn> } {
  return {
    rpc: vi.fn(async (fn: string) => answers[fn] ?? (fn === 'shared_list' ? { data: list } : { data: null })),
    track: vi.fn(async () => undefined),
  };
}

const get = (query: string) => new Request(`http://kong:8000/functions/v1/shared-list${query}`);
const post = (body: unknown) =>
  new Request('http://kong:8000/functions/v1/shared-list', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) });
const tick = { token, op: 'tick', line: 0, checked: true, version };

describe('shared-list endpoint', () => {
  it('reads the list through the database (FR-005)', async () => {
    const d = deps();
    const res = await handle(get(`?token=${token}`), d);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(list);
    expect(d.rpc).toHaveBeenCalledWith('shared_list', { p_token: token });
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('x-robots-tag')).toBe('noindex');
  });

  it('passes on only what the database returns: no ids, no emails (SC-002)', async () => {
    const body = JSON.stringify(await (await handle(get(`?token=${token}&guest=${guest}`), deps())).json());
    expect(body).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/);
    expect(body).not.toContain('@');
  });

  it('answers "not shared" for a stopped, ended or Only me link, or a guess (SC-001)', async () => {
    for (const query of [`?token=${token}`, '?token=short', '']) {
      const res = await handle(get(query), deps({ shared_list: { data: null } }));
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual({ status: 'not_shared' });
    }
  });

  it('counts a guest once and sends list_shared_opened then (FR-003)', async () => {
    const first = deps({ shared_list_opened: { data: { type: 'classic', first: true } } });
    await handle(get(`?token=${token}&guest=${guest}`), first);
    expect(first.rpc).toHaveBeenCalledWith('shared_list_opened', { p_token: token, p_guest: guest });
    expect(first.track).toHaveBeenCalledWith('list_shared_opened', { type: 'classic' });
    const again = deps({ shared_list_opened: { data: { type: 'classic', first: false } } });
    await handle(get(`?token=${token}&guest=${guest}`), again);
    expect(again.track).not.toHaveBeenCalled();
  });

  it('never counts a malformed guest id, and a failed count still opens the list', async () => {
    const d = deps();
    await handle(get(`?token=${token}&guest=1.2.3.4`), d);
    expect(d.rpc).not.toHaveBeenCalledWith('shared_list_opened', expect.anything());
    const failing = deps();
    failing.track.mockRejectedValue(new Error('down'));
    failing.rpc.mockImplementation(async (fn: string) => (fn === 'shared_list' ? { data: list } : { data: { type: 'classic', first: true } }));
    expect((await handle(get(`?token=${token}&guest=${guest}`), failing)).status).toBe(200);
  });

  it('does not ask the database about a malformed token', async () => {
    const d = deps();
    await handle(get('?token=../../etc'), d);
    await handle(post({ ...tick, token: '../../etc' }), d);
    expect(d.rpc).not.toHaveBeenCalled();
  });

  it('sends a tick to the database, which checks the link again (FR-007)', async () => {
    const d = deps({ shared_list_tick: { data: 'ok' } });
    const res = await handle(post(tick), d);
    expect(d.rpc).toHaveBeenCalledWith('shared_list_tick', { p_token: token, p_line: 0, p_checked: true, p_version: version });
    expect(await res.json()).toEqual({ status: 'ok' });
    expect(await (await handle(post(tick), deps({ shared_list_tick: { data: 'moved' } }))).json()).toEqual({ status: 'moved' });
    expect((await handle(post(tick), deps({ shared_list_tick: { data: 'invalid' } }))).status).toBe(400);
  });

  it('says why a write is refused: view only, no longer shared, too many (FR-010)', async () => {
    expect((await handle(post(tick), deps({ shared_list_tick: { refused: 'read_only' } }))).status).toBe(403);
    expect((await handle(post(tick), deps({ shared_list_tick: { refused: 'not_shared' } }))).status).toBe(404);
    expect((await handle(post(tick), deps({ shared_list_tick: { refused: 'too_many' } }))).status).toBe(429);
  });

  it('refuses anything else before the database sees it', async () => {
    const d = deps();
    for (const body of [
      'not json',
      { ...tick, op: 'set_body', body: 'anything' },
      { ...tick, line: -1 },
      { ...tick, line: 1.5 },
      { ...tick, line: 20001 },
      { ...tick, checked: 'yes' },
      { ...tick, version: 'x' },
      { ...tick, version: undefined },
    ]) {
      expect((await handle(post(body), d)).status).toBe(400);
    }
    expect(d.rpc).not.toHaveBeenCalled();
    expect((await handle(new Request('http://kong:8000/functions/v1/shared-list', { method: 'DELETE' }), d)).status).toBe(405);
  });

  it('answers a failure without saying what failed', async () => {
    const d = deps();
    d.rpc.mockRejectedValue(new Error('connection refused at 10.0.0.3'));
    const res = await handle(get(`?token=${token}`), d);
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ status: 'error' });
  });
});
