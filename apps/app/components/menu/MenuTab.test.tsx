// Spec 101 FR-004, FR-007: /menu from 960 opens the last settings page opened on this device in its
// place (else Your account; an admin page a non-admin can't open, Your account too). Below 960 it is
// the Menu as before.
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { fakeTracker } from '../../test/fakes';
import type { MenuScreenProps } from './MenuScreen';
import MenuTab from '../../app/(tabs)/menu';

const dims = vi.hoisted(() => ({ width: 1180, height: 820 }));
vi.mock('react-native', async (actual) => ({ ...(await actual<typeof import('react-native')>()), useWindowDimensions: () => ({ ...dims, scale: 2, fontScale: 1 }) }));
const nav = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock('expo-router', () => ({
  router: { replace: nav.replace, push: vi.fn(), navigate: vi.fn() },
  // The tab is focused while it is shown.
  useFocusEffect: (effect: () => (() => void) | undefined) => useEffect(effect, [effect]),
}));
vi.mock('../../lib/tracker', () => ({ config: { env: 'prod', commit: '' } }));
const stored = vi.hoisted(() => ({ last: null as string | null }));
vi.mock('../../lib/settings-split', async (actual) => ({
  ...(await actual<typeof import('../../lib/settings-split')>()),
  readLastPage: () => Promise.resolve(stored.last),
}));
const menu = vi.hoisted(() => ({ admin: false, adminKnown: true }));
vi.mock('./use-menu-props', () => ({
  useMenuProps: () => ({
    props: {
      details: {},
      me: { name: 'Gabriel', initial: 'G', color: 'sky' },
      othersWithApp: [],
      familyName: 'The Demanges',
      memberNames: ['Gabriel'],
      admin: menu.admin,
      tracker: fakeTracker(),
      onOpenUrl: vi.fn(),
    } satisfies Omit<MenuScreenProps, 'onNavigate' | 'footer'>,
    adminKnown: menu.adminKnown,
  }),
}));

beforeEach(() => {
  dims.width = 1180;
  stored.last = null;
  menu.admin = false;
  menu.adminKnown = true;
  nav.replace.mockClear();
});
afterEach(cleanup);

describe('/menu (spec 101)', () => {
  it('FR-004: from 960, opens the last page in its place', async () => {
    stored.last = 'kitchen';
    render(<MenuTab />);
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith('/settings/kitchen'));
    expect(screen.queryByRole('heading', { name: 'Menu' })).toBeNull();
  });

  it('FR-004: Your account when no page was opened on this device', async () => {
    render(<MenuTab />);
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith('/settings/account'));
  });

  it('Warnings: an admin page the member can no longer open falls back to Your account, once the check answers', async () => {
    stored.last = 'admin';
    menu.adminKnown = false;
    const { rerender } = render(<MenuTab />);
    await new Promise((r) => setTimeout(r, 10));
    expect(nav.replace).not.toHaveBeenCalled();
    menu.adminKnown = true;
    rerender(<MenuTab />);
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith('/settings/account'));
  });

  it('reopens an admin page for the app admin', async () => {
    stored.last = 'admin_free_plans';
    menu.admin = true;
    render(<MenuTab />);
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith('/settings/admin-free-plans'));
  });

  it('below 960, the Menu as before', async () => {
    dims.width = 820;
    stored.last = 'kitchen';
    render(<MenuTab />);
    expect(screen.getByRole('heading', { name: 'Menu' })).toBeTruthy();
    await new Promise((r) => setTimeout(r, 10));
    expect(nav.replace).not.toHaveBeenCalled();
  });
});
