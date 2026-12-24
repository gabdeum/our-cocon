// Spec 106 FR-002, FR-003 on a list's share sheet (design/ui/OC-Lists.md › Sharing).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ToastProvider } from '../../lib/toast';
import { ShareListSheet } from './ShareListSheet';
import type { ShareLink, ShareLinkApi } from '../shared/ShareLinkSheet';
import { fakeTracker } from '../../test/fakes';
import { expectAccessible } from '../../test/axe';

vi.mock('react-native', async (actual) => ({ ...(await actual<typeof import('react-native')>()), useWindowDimensions: () => ({ width: 390, height: 844, scale: 2, fontScale: 1 }) }));
vi.mock('expo-linking', () => ({ createURL: (p: string) => `ourcocon://${p}` }));
vi.mock('expo-clipboard', () => ({ setStringAsync: vi.fn() }));

afterEach(() => cleanup());

const token = 'b'.repeat(43);
const url = `${window.location.origin}/l/${token}`;
const link: ShareLink = { token, duration: 'none', expires_at: null, can_edit: true, created_at: new Date(Date.now() - 5 * 3_600_000 - 1000).toISOString(), opened: { count: 0, names: [] } };

function fakeApi(over: Partial<ShareLinkApi> = {}) {
  return {
    load: vi.fn<ShareLinkApi['load']>().mockResolvedValue(null),
    create: vi.fn<ShareLinkApi['create']>(async (duration, canEdit) => ({ ...link, duration, can_edit: canEdit, created: true })),
    setOptions: vi.fn<ShareLinkApi['setOptions']>().mockResolvedValue(null),
    stop: vi.fn<ShareLinkApi['stop']>().mockResolvedValue(undefined),
    copy: vi.fn<ShareLinkApi['copy']>().mockResolvedValue(true),
    share: vi.fn<ShareLinkApi['share']>().mockResolvedValue('shared'),
    ...over,
  };
}

async function setup(api = fakeApi(), type: 'classic' | 'gift' | 'movie' = 'classic', listText: string | null = 'Weekend jobs\n\n☐ Gutters', giftMode?: boolean) {
  const tracker = fakeTracker();
  render(<ShareListSheet name="Weekend jobs" type={type} giftMode={giftMode} api={api} listText={listText} tracker={tracker} use24h onClose={vi.fn()} />, { wrapper: ToastProvider });
  await act(async () => undefined);
  return { api, tracker };
}

describe('Share a list', () => {
  it('FR-002: titled with the list, Until I stop preselected, the classic switch with its hint', async () => {
    await setup();
    expect(screen.getByText('Share “Weekend jobs”')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Until I stop' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('switch', { name: 'Let people edit it' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByText('They can tick boxes')).toBeTruthy();
    expect(screen.getByText(/They can tick boxes\.$/)).toBeTruthy();
    await expectAccessible();
  });

  it('makes the link and says so with the type and how the sheet showed', async () => {
    const { api, tracker } = await setup();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Create link' })));
    expect(api.create).toHaveBeenCalledWith('none', true);
    expect(tracker.track).toHaveBeenCalledWith('list_share_created', { type: 'classic', duration: 'none', can_edit: true, presentation: 'sheet' });
    expect(screen.getByText(url)).toBeTruthy();
    expect(screen.getByText('Until you stop sharing · Not opened yet')).toBeTruthy();
  });

  it('FR-003: says who opened it', async () => {
    await setup(fakeApi({ load: vi.fn().mockResolvedValue({ ...link, opened: { count: 4, names: ['Mamie Claire'] } }) }));
    expect(screen.getByText('Until you stop sharing · opened by Mamie Claire and 3 others')).toBeTruthy();
    cleanup();
    await setup(fakeApi({ load: vi.fn().mockResolvedValue({ ...link, opened: { count: 2, names: [] } }) }));
    expect(screen.getByText('Until you stop sharing · opened by 2 people')).toBeTruthy();
  });

  it('changes and stops a live link, with the type on each event', async () => {
    const { api, tracker } = await setup(fakeApi({ load: vi.fn().mockResolvedValue(link) }));
    await act(async () => fireEvent.click(screen.getByRole('switch', { name: 'Let people edit it' })));
    expect(api.setOptions).toHaveBeenCalledWith(token, { can_edit: false });
    expect(tracker.track).toHaveBeenCalledWith('list_share_changed', { type: 'classic', can_edit: false });
    fireEvent.click(screen.getByRole('button', { name: 'Stop sharing this link' }));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Stop sharing' })));
    expect(tracker.track).toHaveBeenCalledWith('list_share_stopped', { type: 'classic', hours_active: 5 });
    expect(screen.getByText('Not shared')).toBeTruthy();
  });

  it('FR-008: copies the list as text', async () => {
    const { api } = await setup();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Copy as text' })));
    expect(api.copy).toHaveBeenCalledWith('Weekend jobs\n\n☐ Gutters');
    expect(screen.getByText('List copied')).toBeTruthy();
    cleanup();
    await setup(fakeApi(), 'classic', null);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Copy as text' })));
    expect(screen.getByText('Nothing on the list yet.')).toBeTruthy();
  });

  it('movies have no switch: always view-only', async () => {
    const { api } = await setup(fakeApi(), 'movie');
    expect(screen.queryByRole('switch')).toBeNull();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Create link' })));
    expect(api.create).toHaveBeenCalledWith('none', false);
  });

  it('gift lists: the "I’m getting this" switch, on by default, so guests can take a gift', async () => {
    const { api } = await setup(fakeApi(), 'gift');
    const sw = screen.getByRole('switch', { name: 'Let guests say “I’m getting this”' });
    expect(sw.getAttribute('aria-checked')).toBe('true');
    expect(screen.getByText('So nobody buys the same gift')).toBeTruthy();
    expect(screen.getByText('Anyone with the link can see the list as it changes, without an account. They can say what they’re getting.')).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Create link' })));
    expect(api.create).toHaveBeenCalledWith('none', true);
  });

  it('spec 113: out of gift list mode, a wish list’s link is view only', async () => {
    const { api } = await setup(fakeApi(), 'gift', null, false);
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.getByText('Anyone with the link can see the list as it changes, without an account.')).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Create link' })));
    expect(api.create).toHaveBeenCalledWith('none', false);
  });
});
