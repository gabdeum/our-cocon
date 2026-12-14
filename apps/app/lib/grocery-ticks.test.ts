// Grocery ticks hold on a bad connection: shown at once, saved in the background, never undone by a refetch.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createGroceryTicks, MAX_AGE_MS, SAVED_HOLD_MS, withTicks, type SaveTick, type TickResult, type TickStorage } from './grocery-ticks';

const FAM = '00000000-0000-4000-8000-000000000001';
const ME = '00000000-0000-4000-8000-000000000002';
const MIA = '00000000-0000-4000-8000-000000000003';
const APPLES = '00000000-0000-4000-8000-00000000000a';
const BREAD = '00000000-0000-4000-8000-00000000000b';
const who = { familyId: FAM, userId: ME };
const apples = { id: APPLES, checked: false, checked_by: null, checked_at: null };
const bread = { id: BREAD, checked: true, checked_by: MIA, checked_at: '2026-12-14T09:00:00.000Z' };

function memoryStorage(): TickStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: async (k) => data.get(k) ?? null,
    setItem: async (k, v) => void data.set(k, v),
    removeItem: async (k) => void data.delete(k),
  };
}

function setup(results: TickResult[], { online = true, storage }: { online?: boolean; storage?: TickStorage } = {}) {
  let isOnline = online;
  const onlineListeners = new Set<() => void>();
  const save = vi.fn<SaveTick>(async () => results.shift() ?? 'applied');
  const onSettled = vi.fn();
  const ticks = createGroceryTicks({
    save,
    storage,
    onSettled,
    isOnline: () => isOnline,
    onOnline: (l) => {
      onlineListeners.add(l);
      return () => void onlineListeners.delete(l);
    },
  });
  const goOnline = () => {
    isOnline = true;
    for (const l of [...onlineListeners]) l();
  };
  return { ticks, save, onSettled, goOnline };
}

const shown = (ticks: ReturnType<typeof setup>['ticks'], items = [apples, bread]) => withTicks(items, ticks.pending(), FAM);
const checkedOf = (items: { id: string; checked: boolean }[], id: string) => items.find((i) => i.id === id)?.checked;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-14T10:00:00.000Z'));
});
afterEach(() => vi.useRealTimers());

describe('grocery ticks', () => {
  it('shows a tick at once, and a refetch of the old list can’t undo it until the list agrees', async () => {
    const { ticks, save, onSettled } = setup(['applied']);
    const done = ticks.tick(apples, true, who);
    expect(checkedOf(shown(ticks), APPLES)).toBe(true);
    expect(shown(ticks).find((i) => i.id === APPLES)).toMatchObject({ checked_by: ME, checked_at: '2026-12-14T10:00:00.000Z' });
    await expect(done).resolves.toBe('saved');
    // On time: saved as is.
    expect(save).toHaveBeenCalledWith(APPLES, true, null, ME);
    expect(onSettled).toHaveBeenCalled();
    // A refetch that left before the save landed still says unticked: the tick holds.
    ticks.settle([apples, bread]);
    expect(checkedOf(shown(ticks), APPLES)).toBe(true);
    // The list now agrees: done.
    ticks.settle([{ ...apples, checked: true }, bread]);
    expect(ticks.pending()).toEqual([]);
  });

  it('a saved tick gives way after a while, so someone else’s later change shows', async () => {
    const { ticks, onSettled } = setup(['applied']);
    await ticks.tick(apples, true, who);
    onSettled.mockClear();
    await vi.advanceTimersByTimeAsync(SAVED_HOLD_MS);
    expect(ticks.pending()).toEqual([]);
    expect(onSettled).toHaveBeenCalledOnce();
  });

  it('on a bad connection it keeps the tick and tries again, then only if nobody changed the item since', async () => {
    const { ticks, save } = setup(['retry', 'retry', 'applied']);
    const done = ticks.tick(apples, true, who);
    await vi.advanceTimersByTimeAsync(0);
    expect(checkedOf(shown(ticks), APPLES)).toBe(true);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(checkedOf(shown(ticks), APPLES)).toBe(true);
    await vi.advanceTimersByTimeAsync(2_000);
    await expect(done).resolves.toBe('saved');
    expect(save.mock.calls).toEqual([
      [APPLES, true, null, ME],
      [APPLES, true, '2026-12-14T10:00:00.000Z', ME],
      [APPLES, true, '2026-12-14T10:00:00.000Z', ME],
    ]);
  });

  it('offline it waits for the connection, then saves', async () => {
    const { ticks, save, goOnline } = setup([], { online: false });
    const done = ticks.tick(apples, true, who);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(save).not.toHaveBeenCalled();
    expect(checkedOf(shown(ticks), APPLES)).toBe(true);
    goOnline();
    await expect(done).resolves.toBe('saved');
    expect(save).toHaveBeenCalledWith(APPLES, true, '2026-12-14T10:00:00.000Z', ME);
  });

  it('someone unticked it after my tap: theirs wins', async () => {
    const { ticks, onSettled } = setup(['retry', 'superseded']);
    const done = ticks.tick(apples, true, who);
    await vi.advanceTimersByTimeAsync(1_000);
    await expect(done).resolves.toBe('saved');
    expect(ticks.pending()).toEqual([]);
    expect(checkedOf(shown(ticks), APPLES)).toBe(false);
    expect(onSettled).toHaveBeenCalled();
  });

  it('a refused save says so and shows the list as it is', async () => {
    const { ticks } = setup(['failed']);
    await expect(ticks.tick(bread, false, who)).resolves.toBe('failed');
    expect(checkedOf(shown(ticks), BREAD)).toBe(true);
  });

  it('ticked then unticked while the first is on its way: the last one is saved', async () => {
    const { ticks, save } = setup(['retry', 'applied', 'applied']);
    const first = ticks.tick(apples, true, who);
    await vi.advanceTimersByTimeAsync(0);
    const second = ticks.tick(apples, false, who);
    await vi.advanceTimersByTimeAsync(1_000);
    await expect(Promise.all([first, second])).resolves.toEqual(['saved', 'saved']);
    expect(save.mock.calls.at(-1)?.[1]).toBe(false);
    expect(checkedOf(shown(ticks), APPLES)).toBe(false);
  });

  it('keeps unsaved ticks on the device and picks them up at the next start, saved only if unchanged since', async () => {
    const storage = memoryStorage();
    const before = setup(['retry'], { storage });
    void before.ticks.tick(apples, true, who);
    await vi.advanceTimersByTimeAsync(0);
    expect(storage.data.size).toBe(1);

    const after = setup(['applied'], { storage });
    await after.ticks.resume(ME);
    expect(checkedOf(shown(after.ticks), APPLES)).toBe(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(after.save).toHaveBeenCalledWith(APPLES, true, '2026-12-14T10:00:00.000Z', ME);
    expect(storage.data.size).toBe(0);
  });

  it('never resumes someone else’s ticks, or a day-old one', async () => {
    const storage = memoryStorage();
    const old = { id: BREAD, ...who, checked: false, at: new Date(Date.now() - MAX_AGE_MS - 1).toISOString(), savedAt: null };
    const theirs = { id: APPLES, familyId: FAM, userId: MIA, checked: true, at: new Date().toISOString(), savedAt: null };
    storage.data.set('cocon-grocery-ticks', JSON.stringify([old, theirs]));
    const { ticks, save } = setup([], { storage });
    await ticks.resume(ME);
    expect(ticks.pending()).toEqual([]);
    expect(save).not.toHaveBeenCalled();
  });

  it('signing out forgets them', async () => {
    const storage = memoryStorage();
    const { ticks } = setup(['retry'], { storage, online: false });
    void ticks.tick(apples, true, who);
    await vi.advanceTimersByTimeAsync(0);
    await ticks.clear();
    expect(ticks.pending()).toEqual([]);
    expect(storage.data.size).toBe(0);
  });

  it('only overlays the family’s own list', () => {
    const { ticks } = setup([], { online: false });
    void ticks.tick(apples, true, { familyId: '00000000-0000-4000-8000-0000000000ff', userId: ME });
    expect(checkedOf(shown(ticks), APPLES)).toBe(false);
  });

  it('ignores what was kept on the device if it isn’t a tick list', async () => {
    const storage = memoryStorage();
    storage.data.set('cocon-grocery-ticks', JSON.stringify([{ id: APPLES, familyId: FAM, userId: ME, checked: true, at: 'x") or (1', savedAt: null }]));
    const { ticks, save } = setup([], { storage });
    await ticks.resume(ME);
    expect(ticks.pending()).toEqual([]);
    expect(save).not.toHaveBeenCalled();
  });
});
