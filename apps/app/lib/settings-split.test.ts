// Spec 101 FR-004: /menu from 960 opens the last settings page opened on this device, else Your
// account; an admin page someone can no longer open falls back to Your account (› Warnings).
import { describe, expect, it } from 'vitest';
import type { ChoiceStorage } from './recipe-choices';
import { pageToOpen, readLastPage, writeLastPage } from './settings-split';

function memoryStorage(initial: Record<string, string> = {}): ChoiceStorage & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial));
  return { data, getItem: async (k) => data.get(k) ?? null, setItem: async (k, v) => void data.set(k, v) };
}

describe('last settings page (spec 101 FR-004)', () => {
  it('remembers the page on this device', async () => {
    const storage = memoryStorage();
    expect(await readLastPage(storage)).toBeNull();
    await writeLastPage('kitchen', storage);
    expect(await readLastPage(storage)).toBe('kitchen');
  });

  it('reads nothing it can\'t open in the panel (Help & feedback can, since spec 103)', async () => {
    expect(await readLastPage(memoryStorage({ 'cocon.menu.lastPage': 'help' }))).toBe('help');
    expect(await readLastPage(memoryStorage({ 'cocon.menu.lastPage': 'recipes' }))).toBeNull();
    const failing: ChoiceStorage = { getItem: () => Promise.reject(new Error('no')), setItem: () => Promise.reject(new Error('no')) };
    expect(await readLastPage(failing)).toBeNull();
    await expect(writeLastPage('kitchen', failing)).resolves.toBeUndefined();
  });

  it('opens Your account without one, and in place of an admin page for a non-admin', () => {
    expect(pageToOpen(null, false)).toBe('account');
    expect(pageToOpen('times', false)).toBe('times');
    expect(pageToOpen('admin', false)).toBe('account');
    expect(pageToOpen('admin_free_plans', false)).toBe('account');
    expect(pageToOpen('admin', true)).toBe('admin');
  });
});
