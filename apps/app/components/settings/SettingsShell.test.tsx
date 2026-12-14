// Spec 101 (design/ui/OC-MenuSettings.md › Split view): from 960 every settings page opens beside the
// Menu pane, its row marked, with no way back but the pane; below 960 it is pushed with "Back to
// Menu". Crossing 960 keeps the page (FR-007), and a panel 880+ wide flows the groups in 2 columns.
import { useRef, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { DEFAULT_FAMILY_SETTINGS } from '@cocon/schemas';
import { TextInput } from 'react-native';
import { fakeTracker } from '../../test/fakes';
import { SETTINGS_PAGES } from '../../lib/apps';
import type { PanelPage } from '../../lib/settings-split';
import type { MenuScreenProps } from '../menu/MenuScreen';
import { SettingsShell } from './SettingsShell';
import { SettingsFlow, SettingsGroup, SettingsPage } from './SettingsPage';
import KitchenRoute from '../../app/settings/kitchen';

const dims = vi.hoisted(() => ({ width: 1180, height: 820 }));
vi.mock('react-native', async (actual) => ({ ...(await actual<typeof import('react-native')>()), useWindowDimensions: () => ({ ...dims, scale: 2, fontScale: 1 }) }));

const nav = vi.hoisted(() => ({ pathname: '/settings/kitchen', replace: vi.fn(), push: vi.fn(), back: vi.fn() }));
vi.mock('expo-router', () => ({
  router: { replace: nav.replace, push: nav.push, back: nav.back, canGoBack: () => false },
  usePathname: () => nav.pathname,
}));
const tracker = fakeTracker();
vi.mock('../../lib/session', () => ({ useSession: () => ({ tracker }) }));
vi.mock('../../lib/online', () => ({ useOnline: () => true }));
vi.mock('../../lib/family-settings', () => ({ useFamilySettings: () => ({ settings: DEFAULT_FAMILY_SETTINGS, change: vi.fn() }) }));
vi.mock('../../lib/tracker', () => ({ config: { env: 'prod', commit: '' } }));
vi.mock('../RouteRail', () => ({ RouteRail: () => <nav aria-label="Rail" /> }));
const written = vi.hoisted(() => [] as string[]);
vi.mock('../../lib/settings-split', async (actual) => ({
  ...(await actual<typeof import('../../lib/settings-split')>()),
  writeLastPage: (page: string) => {
    written.push(page);
    return Promise.resolve();
  },
}));
const menu: Omit<MenuScreenProps, 'onNavigate' | 'footer'> = {
  details: { reminders: '2 to do', timers: 'None running' },
  me: { name: 'Gabriel', initial: 'G', color: 'sky' },
  othersWithApp: [],
  familyName: 'The Demanges',
  memberNames: ['Gabriel', 'Eva', 'James'],
  connected: 2,
  deleted: 1,
  admin: true,
  tracker,
  onOpenUrl: vi.fn(),
};
vi.mock('../menu/use-menu-props', () => ({ useMenuProps: () => ({ props: menu, adminKnown: true }) }));

beforeEach(() => {
  dims.width = 1180;
  dims.height = 820;
  written.length = 0;
  nav.replace.mockClear();
  nav.push.mockClear();
});
afterEach(cleanup);

/** Each panel page and its Menu pane row's name (the profile card for Your account). */
const ROWS: Record<PanelPage, RegExp> = {
  account: /^Gabriel, Your account$/,
  notifications: /^Notifications$/,
  display: /^Language & display$/,
  ai: /^AI assistants/,
  calendars: /^Connected calendars$/,
  family: /^Family/,
  times: /^Times of day$/,
  kitchen: /^Kitchen & shopping$/,
  plan: /^Plan$/,
  help: /^Help & feedback$/,
  deleted: /^Recently deleted/,
  admin: /^Family check-ins$/,
  admin_free_plans: /^Free plans$/,
};
const PAGES = Object.keys(ROWS) as PanelPage[];

const page = (title = 'Kitchen & shopping') => (
  <SettingsPage title={title} scope="family" onBack={vi.fn()}>
    <SettingsGroup title="Shopping">
      <TextInput aria-label="Store" />
    </SettingsGroup>
  </SettingsPage>
);
const marked = () => screen.getAllByRole('link').filter((l) => l.getAttribute('aria-current') === 'page');
const markedName = () => marked().map((l) => l.getAttribute('aria-label') ?? l.textContent);

describe('settings split view (spec 101)', () => {
  it('SC-001: at 1180 × 820 and 1366 × 1024, every page opens in the panel with its row marked', () => {
    expect(PAGES.sort()).toEqual((Object.keys(SETTINGS_PAGES) as string[]).sort());
    for (const [width, height] of [
      [1180, 820],
      [1366, 1024],
    ] as const) {
      dims.width = width;
      dims.height = height;
      for (const key of PAGES) {
        render(<SettingsShell page={key}>{page(`Page ${key}`)}</SettingsShell>);
        expect(screen.getByRole('navigation', { name: 'Rail' })).toBeTruthy();
        expect(screen.getByRole('navigation', { name: 'Menu' })).toBeTruthy();
        expect(markedName()).toHaveLength(1);
        expect(markedName()[0]).toMatch(ROWS[key]);
        // The title is the page's heading; no back link in the panel.
        expect(screen.getByRole('heading', { name: `Page ${key}, whole family` })).toBeTruthy();
        expect(screen.queryByRole('button', { name: 'Back to Menu' })).toBeNull();
        cleanup();
      }
    }
  });

  it('FR-004: opening a page remembers it on this device', () => {
    render(<SettingsShell page="times">{page()}</SettingsShell>);
    expect(written).toEqual(['times']);
  });

  it('FR-003: a pane row swaps the page in place; To-dos is pushed', () => {
    nav.pathname = '/settings/kitchen';
    render(<SettingsShell page="kitchen">{page()}</SettingsShell>);
    fireEvent.click(screen.getByRole('link', { name: /^Notifications/ }));
    expect(nav.replace).toHaveBeenLastCalledWith('/settings/notifications');
    expect(tracker.track).toHaveBeenLastCalledWith('menu_row_opened', { row: 'notifications', scope: 'you', layout: 'split' });
    // The open page's own row changes nothing.
    nav.replace.mockClear();
    vi.mocked(tracker.track).mockClear();
    fireEvent.click(screen.getByRole('link', { name: /^Kitchen & shopping/ }));
    expect(nav.replace).not.toHaveBeenCalled();
    expect(tracker.track).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('link', { name: 'To-dos, 2 to do' }));
    expect(nav.push).toHaveBeenLastCalledWith('/reminders');
  });

  it('FR-005: a page pushed from another keeps its back link in the panel', () => {
    render(
      <SettingsShell page="display" sub>
        <SettingsPage title="Language" backLabel="Back to Language & display" onBack={vi.fn()}>
          <SettingsGroup title="Language">{null}</SettingsGroup>
        </SettingsPage>
      </SettingsShell>,
    );
    expect(markedName()).toEqual(['Language & display']);
    expect(screen.getByRole('button', { name: 'Back to Language & display' })).toBeTruthy();
  });

  it('SC-002: rotating from 1180 to 820 keeps the same page, now pushed with "Back to Menu"', () => {
    const mounts = { count: 0 };
    function Typed() {
      const first = useRef(true);
      if (first.current) {
        first.current = false;
        mounts.count += 1;
      }
      const [value, setValue] = useState('');
      return <TextInput aria-label="Store" value={value} onChangeText={setValue} />;
    }
    const tree = () => (
      <SettingsShell page="kitchen">
        <SettingsPage title="Kitchen & shopping" scope="family" onBack={vi.fn()}>
          <Typed />
        </SettingsPage>
      </SettingsShell>
    );
    const { rerender } = render(tree());
    fireEvent.change(screen.getByLabelText('Store'), { target: { value: 'Lidl' } });
    expect(screen.queryByRole('button', { name: 'Back to Menu' })).toBeNull();
    dims.width = 820;
    dims.height = 1180;
    rerender(tree());
    expect(screen.queryByRole('navigation', { name: 'Menu' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Back to Menu' })).toBeTruthy();
    expect((screen.getByLabelText('Store') as HTMLInputElement).value).toBe('Lidl');
    expect(mounts.count).toBe(1);
  });

  it('SC-003: reloading /settings/kitchen on a laptop shows the split view with Kitchen & shopping marked', () => {
    dims.width = 1440;
    dims.height = 900;
    render(<KitchenRoute />);
    expect(screen.getByRole('navigation', { name: 'Menu' })).toBeTruthy();
    expect(markedName()).toEqual(['Kitchen & shopping']);
    expect(screen.getByRole('heading', { name: 'Kitchen & shopping, whole family' })).toBeTruthy();
  });

  it('FR-006: a panel 880+ wide flows the groups into 2 columns, top to bottom', () => {
    render(
      <SettingsShell page="display">
        <SettingsPage title="Language & display" scope="you" onBack={vi.fn()}>
          <SettingsFlow>
            <SettingsGroup title="One">{null}</SettingsGroup>
            <SettingsGroup title="Two">{null}</SettingsGroup>
            <>
              <SettingsGroup title="Three">{null}</SettingsGroup>
            </>
          </SettingsFlow>
        </SettingsPage>
      </SettingsShell>,
    );
    expect(screen.queryByTestId('settings-columns')).toBeNull();
    // jsdom has no layout: give the panel its width through the handler react-native-web keeps for onLayout.
    const panel = screen.getByTestId('settings-panel') as HTMLElement & { __reactLayoutHandler?: (e: unknown) => void };
    act(() => panel.__reactLayoutHandler?.({ nativeEvent: { layout: { x: 0, y: 0, width: 900, height: 700 } } }));
    const columns = screen.getByTestId('settings-columns');
    // Three groups: two in the first column, the third (from a fragment) in the second.
    expect([...columns.children].map((c) => [...c.querySelectorAll('[role="heading"]')].map((h) => h.textContent))).toEqual([['One', 'Two'], ['Three']]);
    // Narrower than 880: one column again.
    act(() => panel.__reactLayoutHandler?.({ nativeEvent: { layout: { x: 0, y: 0, width: 879, height: 700 } } }));
    expect(screen.queryByTestId('settings-columns')).toBeNull();
  });
});
