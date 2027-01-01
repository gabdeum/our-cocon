import { describe, expect, it, vi } from 'vitest';
import { clearPendingSave, PENDING_SAVE_MS, pendingSave, pendingSavePath, rememberPendingSave } from './pending-save';

vi.mock('@react-native-async-storage/async-storage', () => ({ default: {} }));

// Spec 019 FR-004: a save waiting through sign-in, and never for the next person on the device.
function memory() {
  const data = new Map<string, string>();
  return {
    getItem: vi.fn(async (k: string) => data.get(k) ?? null),
    setItem: vi.fn(async (k: string, v: string) => void data.set(k, v)),
    removeItem: vi.fn(async (k: string) => void data.delete(k)),
  };
}
const token = 'a'.repeat(43);

describe('pending save', () => {
  it('waits for the link through sign-in', async () => {
    const s = memory();
    await rememberPendingSave({ token }, s, 1000);
    expect(await pendingSave(s, 1000 + 60_000)).toEqual({ token });
  });

  it('forgets it after an hour, or once cleared (sign-out)', async () => {
    const s = memory();
    await rememberPendingSave({ token }, s, 0);
    expect(await pendingSave(s, PENDING_SAVE_MS + 1)).toBeNull();
    await rememberPendingSave({ token }, s, 0);
    await clearPendingSave(s);
    expect(await pendingSave(s, 1)).toBeNull();
  });

  it('waits for a recipe of a shared list too, and goes back to its page (spec 114)', async () => {
    const s = memory();
    const recipe = '11111111-1111-4111-8111-111111111111';
    await rememberPendingSave({ token, recipe }, s, 1000);
    const waiting = await pendingSave(s, 2000);
    expect(waiting).toEqual({ token, recipe });
    expect(pendingSavePath({ token, recipe })).toBe(`/l/${token}/recipes/${recipe}`);
    expect(pendingSavePath({ token })).toBe(`/r/${token}`);
  });

  it('waits for a whole shared list, and goes back to its page (spec 120)', async () => {
    const s = memory();
    await rememberPendingSave({ token, list: true }, s, 1000);
    expect(await pendingSave(s, 2000)).toEqual({ token, list: true });
    expect(pendingSavePath({ token, list: true })).toBe(`/l/${token}`);
  });

  it('ignores anything that is not a share link', async () => {
    const s = memory();
    await s.setItem('cocon.pendingSave', JSON.stringify({ token: '../x', at: 0 }));
    expect(await pendingSave(s, 1)).toBeNull();
    await s.setItem('cocon.pendingSave', JSON.stringify({ token, recipe: '../x', at: 0 }));
    expect(await pendingSave(s, 1)).toBeNull();
    await s.setItem('cocon.pendingSave', 'not json');
    expect(await pendingSave(s, 1)).toBeNull();
  });
});
