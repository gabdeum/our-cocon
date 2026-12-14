// Spec 100 SC-001 and SC-006: every setting of the retired pages (Calendar, Recipes, Groceries and the
// account part of Family) has one new home, reached from the Menu, and nothing still uses the old pages.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SETTINGS_PAGES } from './apps';

const root = join(import.meta.dirname, '..');
/** The route file Expo Router serves for a path. */
const routeFile = (href: string) => [join(root, 'app', `${href}.tsx`), join(root, 'app', href, 'index.tsx')].find(existsSync);
/** The component a route renders, read from its source. */
const source = (path: string) => readFileSync(join(root, path), 'utf8');

/** Old control → the Menu row that holds it now, and the component that draws it. */
const MOVES: [control: string, row: keyof typeof SETTINGS_PAGES, component: string][] = [
  ['Calendar › Time format', 'display', 'components/settings/DisplaySettings.tsx'],
  ['Calendar › Week starts on', 'display', 'components/settings/DisplaySettings.tsx'],
  ['Calendar › Opens on', 'display', 'components/settings/DisplaySettings.tsx'],
  ['Calendar › Show birthdays', 'display', 'components/settings/DisplaySettings.tsx'],
  ['Calendar › Fade past days', 'display', 'components/settings/DisplaySettings.tsx'],
  ['Calendar › Family and my time zone', 'display', 'components/settings/DisplaySettings.tsx'],
  ['Calendar › Times of day', 'times', 'components/settings/TimesSettings.tsx'],
  ['Recipes › Units', 'display', 'components/settings/DisplaySettings.tsx'],
  ['Recipes › Kitchen scale', 'kitchen', 'components/settings/KitchenSettings.tsx'],
  ['Recipes › Thermometer', 'kitchen', 'components/settings/KitchenSettings.tsx'],
  ['Recipes › Keep screen on', 'kitchen', 'components/settings/KitchenSettings.tsx'],
  ['Groceries › Where you shop', 'kitchen', 'components/settings/KitchenSettings.tsx'],
  ['Groceries › Round up to store sizes', 'kitchen', 'components/settings/KitchenSettings.tsx'],
  ['Family › Your name', 'account', 'components/settings/AccountSettings.tsx'],
  ['Family › My color', 'account', 'components/settings/AccountSettings.tsx'],
  ['Family › Sign out and deletions', 'account', 'components/settings/AccountSettings.tsx'],
];

describe('Settings moves (spec 100)', () => {
  it.each(MOVES)('SC-001: %s lives on the %s page', (_control, row, component) => {
    const file = routeFile(SETTINGS_PAGES[row]) ?? '';
    expect(file, SETTINGS_PAGES[row]).not.toBe('');
    const name = (component.split('/').pop() ?? '').replace('Settings.tsx', '');
    expect(readFileSync(file, 'utf8')).toContain(name);
    expect(existsSync(join(root, component))).toBe(true);
  });

  it('SC-006: the old pages are gone, and no file imports them', () => {
    for (const old of ['/settings/calendar', '/settings/recipes', '/settings/groceries']) expect(routeFile(old), old).toBeUndefined();
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        if (name === 'node_modules' || name.startsWith('.')) continue;
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else if (/\.tsx?$/.test(name)) files.push(path);
      }
    };
    for (const dir of ['app', 'components', 'lib']) walk(join(root, dir));
    const offenders = files.filter((f) => /from '[^']*\/(CalendarSettings|RecipesSettings)'|GroceriesSettingsPage|['"/]settings\/(calendar|recipes|groceries)\b/.test(readFileSync(f, 'utf8')));
    expect(offenders.map((f) => f.slice(root.length + 1)).filter((f) => f !== 'lib/apps.test.ts')).toEqual([]);
    expect(source('app/_layout.tsx')).not.toMatch(/settings\/(calendar|recipes|groceries)"/);
  });
});
