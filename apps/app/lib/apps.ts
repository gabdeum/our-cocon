import type { IconName } from '@cocon/ui';
import { strings } from '../strings';

/**
 * Spec 029 FR-002: every part of the app, in the Menu's Apps. The first three open their tab;
 * the rest have no tab (Timers, 032-later L20; Reminders, spec 057). A new app is one more entry here, and its detail
 * in the Menu tab.
 */
export const APPS = [
  // Spec 100: the order of design/ui/OC-MenuSettings.md › Menu, 3 across.
  { key: 'calendar', icon: 'calendar', name: strings.menu.calendar, href: '/calendar' },
  { key: 'reminders', icon: 'check', name: strings.menu.reminders, href: '/reminders' },
  { key: 'recipes', icon: 'recipes', name: strings.menu.recipes, href: '/recipes' },
  { key: 'groceries', icon: 'groceries', name: strings.menu.groceries, href: '/groceries' },
  // Spec 105 FR-003: after Groceries, which keeps its own tile.
  { key: 'lists', icon: 'lists', name: strings.menu.lists, href: '/lists' },
  { key: 'timers', icon: 'timer', name: strings.menu.timers, href: '/timers' },
] as const satisfies readonly { key: string; icon: IconName; name: string; href: string }[];

export type AppKey = (typeof APPS)[number]['key'];

/** Spec 100 FR-001: the Menu's rows, by their analytics name and where they go. */
export const SETTINGS_PAGES = {
  account: '/settings/account',
  notifications: '/settings/notifications',
  display: '/settings/display',
  ai: '/settings/ai',
  calendars: '/settings/connected-calendars',
  family: '/settings/family',
  times: '/settings/times',
  kitchen: '/settings/kitchen',
  /** Spec 095 FR-011. */
  plan: '/settings/plan',
  /** Spec 103. */
  help: '/settings/help',
  deleted: '/settings/deleted',
  /** Spec 083: app admins only. */
  admin: '/settings/admin-checkins',
  /** Spec 095 FR-019: app admins only. */
  admin_free_plans: '/settings/admin-free-plans',
} as const;

export type SettingsPage = keyof typeof SETTINGS_PAGES;
