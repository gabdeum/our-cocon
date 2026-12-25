// Spec 105 FR-003: Groceries is a page over Lists below 600, so Back and the swipe go to Lists
// wherever it was opened from; from 600 it's a tab.
import { beforeEach, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => ({ list: [] as string[] }));
vi.mock('expo-router', () => ({
  router: Object.fromEntries(['navigate', 'push', 'dismissTo'].map((k) => [k, (href: string) => calls.list.push(`${k} ${href}`)])),
}));
const { openGroceries } = await import('./open-groceries');

beforeEach(() => {
  calls.list = [];
});

it('on a phone, puts Lists underneath, then opens the page', () => {
  openGroceries('compact');
  expect(calls.list).toEqual(['navigate /(tabs)/lists', 'push /(page)/groceries']);
});

it('from a page over the tabs (a recipe), closes back to Lists first', () => {
  openGroceries('compact', 'page');
  expect(calls.list).toEqual(['dismissTo /(tabs)/lists', 'push /(page)/groceries']);
});

it('from 600, opens the tab', () => {
  openGroceries('medium');
  openGroceries('expanded', 'page');
  expect(calls.list).toEqual(['navigate /(tabs)/groceries', 'dismissTo /(tabs)/groceries']);
});
