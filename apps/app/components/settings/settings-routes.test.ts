// Spec 101 FR-001, SC-001: every /settings/* page opens beside the Menu pane from 960, with its own
// row marked (a page pushed from another, with its parent's). Full-screen flows and redirects don't.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '../../app/settings');
const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : [join(dir, f)]));

const EXPECTED: Record<string, string | null> = {
  'account.tsx': 'account',
  'admin-checkins.tsx': 'admin',
  'admin-free-plans.tsx': 'admin_free_plans',
  'ai.tsx': 'ai',
  'deleted.tsx': 'deleted',
  'display.tsx': 'display',
  'family.tsx': 'family',
  'kitchen.tsx': 'kitchen',
  'language.tsx': 'display sub',
  'notifications.tsx': 'notifications',
  'plan.tsx': 'plan',
  'times.tsx': 'times',
  'connected-calendars/index.tsx': 'calendars',
  'connected-calendars/[id].tsx': 'calendars sub',
  'help/index.tsx': 'help',
  // The old /settings redirects to the Menu; New calendar and Write to us (spec 103) are full-screen flows (FR-005).
  'index.tsx': null,
  'connected-calendars/new.tsx': null,
  'help/write.tsx': null,
};

describe('settings routes (spec 101)', () => {
  it('wraps each page in the split view with its Menu row', () => {
    const found = Object.fromEntries(
      files(root)
        .filter((f) => f.endsWith('.tsx') && !f.endsWith('.test.tsx'))
        .map((f) => {
          const shell = /<SettingsShell page="(\w+)"( sub)?>/.exec(readFileSync(f, 'utf8'));
          return [relative(root, f), shell ? `${shell[1]}${shell[2] ?? ''}` : null];
        }),
    );
    expect(found).toEqual(EXPECTED);
  });
});
