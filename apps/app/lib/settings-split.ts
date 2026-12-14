import { SETTINGS_PAGES, type SettingsPage } from './apps';
import { deviceStorage, type ChoiceStorage } from './recipe-choices';

/**
 * Spec 101: the Menu and its settings side by side from 960. These are the pages the panel can
 * show: every Menu row but Help & feedback, which opens the website until spec 103.
 */
export type PanelPage = Exclude<SettingsPage, 'help'>;

const KEY = 'cocon.menu.lastPage';
const ADMIN_PAGES: readonly PanelPage[] = ['admin', 'admin_free_plans'];

const isPanelPage = (value: string | null): value is PanelPage => value !== null && value !== 'help' && value in SETTINGS_PAGES;

/** FR-004: the last settings page opened on this device, or null (none yet, or unreadable). */
export async function readLastPage(storage: ChoiceStorage = deviceStorage): Promise<PanelPage | null> {
  try {
    const value = await storage.getItem(KEY);
    return isPanelPage(value) ? value : null;
  } catch {
    return null;
  }
}

/** Remembers the page, on this device only. A failed write only means `/menu` opens Your account. */
export async function writeLastPage(page: PanelPage, storage: ChoiceStorage = deviceStorage): Promise<void> {
  try {
    await storage.setItem(KEY, page);
  } catch {
    // Nothing to tell the member: the next open falls back to Your account.
  }
}

/**
 * The page `/menu` opens at 960+: the last one, else Your account. An admin page someone can no
 * longer open (admin rights removed) falls back to Your account too (spec 101 › Warnings).
 */
export function pageToOpen(last: PanelPage | null, admin: boolean): PanelPage {
  if (last === null) return 'account';
  if (ADMIN_PAGES.includes(last) && !admin) return 'account';
  return last;
}

export const hrefOf = (page: PanelPage) => SETTINGS_PAGES[page];
