// Spec 115 FR-001 to FR-004, FR-007 on a list's share sheet, on 106's link (design/ui/OC-RecipeLists.md › Share sheet).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { ToastProvider } from '../../lib/toast';
import { ShareListSheet, type SharePublic, type ShareListSheetProps } from './ShareListSheet';
import type { ShareLink, ShareLinkApi } from '../shared/use-share-link';
import { fakeTracker } from '../../test/fakes';
import { expectAccessible } from '../../test/axe';

vi.mock('react-native', async (actual) => ({ ...(await actual<typeof import('react-native')>()), useWindowDimensions: () => ({ width: 390, height: 844, scale: 2, fontScale: 1 }) }));
vi.mock('expo-linking', () => ({ createURL: (p: string) => `ourcocon://${p}` }));
vi.mock('expo-clipboard', () => ({ setStringAsync: vi.fn() }));

afterEach(() => cleanup());

const token = 'b'.repeat(43);
const url = `${window.location.origin}/l/${token}`;
const link: ShareLink = { token, duration: 'none', expires_at: null, access: 'look', created_at: new Date(Date.now() - 5 * 3_600_000 - 1000).toISOString(), opened: { count: 0, names: [] } };

function fakeApi(over: Partial<ShareLinkApi> = {}) {
  return {
    load: vi.fn<ShareLinkApi['load']>().mockResolvedValue(null),
    create: vi.fn<ShareLinkApi['create']>(async (duration, access) => ({ ...link, duration, access, created: true })),
    setOptions: vi.fn<ShareLinkApi['setOptions']>().mockResolvedValue(null),
    stop: vi.fn<ShareLinkApi['stop']>().mockResolvedValue(undefined),
    copy: vi.fn<ShareLinkApi['copy']>().mockResolvedValue(true),
    share: vi.fn<ShareLinkApi['share']>().mockResolvedValue('shared'),
    ...over,
  };
}

/** A list's choice, kept as the database would. */
function choice(over: Partial<SharePublic> = {}): SharePublic {
  return { type: 'recipe', on: false, name: 'The Demange cocon', about: '', followers: undefined, autoAdd: false, onChange: vi.fn<SharePublic['onChange']>().mockResolvedValue(undefined), onStopped: vi.fn(), ...over };
}

async function setup(over: Partial<ShareListSheetProps> = {}) {
  const tracker = fakeTracker();
  const api = over.api ?? fakeApi();
  const props: ShareListSheetProps = { name: 'Weekend jobs', type: 'classic', publicList: null, api, listText: 'Weekend jobs\n\n☐ Gutters', tracker, use24h: true, online: true, onClose: vi.fn(), ...over };
  const view = render(<ShareListSheet {...props} />, { wrapper: ToastProvider });
  await act(async () => undefined);
  return { api, tracker, again: (next: Partial<ShareListSheetProps>) => view.rerender(<ShareListSheet {...props} {...next} />) };
}
const tap = (role: string, name: string | RegExp) => act(async () => void fireEvent.click(screen.getByRole(role, { name })));

describe('Share a list by link', () => {
  it('opening makes no link; Copy link makes it, then copies it', async () => {
    const { api, tracker } = await setup();
    expect(screen.getByText('Share “Weekend jobs”')).toBeTruthy();
    expect(screen.getByText('No link yet')).toBeTruthy();
    expect(api.create).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Stop sharing' })).toBeNull();
    await expectAccessible();
    await tap('button', 'Copy link');
    expect(api.create).toHaveBeenCalledWith('none', 'look');
    expect(api.copy).toHaveBeenCalledWith(url);
    expect(tracker.track).toHaveBeenCalledWith('list_share_created', { type: 'classic', duration: 'none', access: 'look', presentation: 'sheet' });
    expect(screen.getByText(url)).toBeTruthy();
    expect(screen.getByText('Link copied')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Stop sharing' })).toBeTruthy();
  });

  it('Message, Email and More make it too, once', async () => {
    const { api } = await setup();
    await tap('button', 'Message');
    await tap('button', 'More');
    expect(api.create).toHaveBeenCalledOnce();
    expect(api.share).toHaveBeenCalledTimes(2);
    expect(api.share).toHaveBeenCalledWith(token);
  });

  it('a link that can’t be made says so, and nothing is copied', async () => {
    const { api } = await setup({ api: fakeApi({ create: vi.fn().mockRejectedValue(new Error('down')) }) });
    await tap('button', 'Copy link');
    expect(screen.getByText("Couldn't create the link. Check your connection and try again.")).toBeTruthy();
    expect(api.copy).not.toHaveBeenCalled();
  });

  it('Works until you stop sharing · Change shows How long', async () => {
    const { api, tracker } = await setup({ api: fakeApi({ load: vi.fn().mockResolvedValue({ ...link, opened: { count: 4, names: ['Mamie Claire'] } }) }) });
    expect(screen.getByText('Opened by Mamie Claire and 3 others')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'This week' })).toBeNull();
    await tap('button', 'Change');
    await tap('button', 'This week');
    expect(api.setOptions).toHaveBeenCalledWith(token, { duration: 'week' });
    expect(tracker.track).toHaveBeenCalledWith('list_share_changed', { type: 'classic', duration: 'week' });
  });

  it('spec 117 FR-001: Notes choose Just look or Edit, at once on the live link', async () => {
    const { api, tracker } = await setup({ api: fakeApi({ load: vi.fn().mockResolvedValue(link) }) });
    expect(screen.getByText('Only people with the link can see it. No account needed.')).toBeTruthy();
    expect(screen.getByRole('group', { name: 'What they can do' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Just look' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByRole('switch')).toBeNull();
    await tap('button', 'Just look');
    expect(api.setOptions).not.toHaveBeenCalled();
    await tap('button', 'Edit');
    expect(api.setOptions).toHaveBeenCalledWith(token, { access: 'edit' });
    expect(tracker.track).toHaveBeenCalledWith('list_share_changed', { type: 'classic', access: 'edit' });
    expect(screen.getByRole('button', { name: 'Edit' }).getAttribute('aria-pressed')).toBe('true');
    await expectAccessible();
  });

  it('spec 117 FR-001: Edit picked before a link is what the link is made with', async () => {
    const { api } = await setup({ type: 'gift', giftMode: false, publicList: choice({ type: 'gift' }) });
    await tap('button', 'Edit');
    expect(api.create).not.toHaveBeenCalled();
    await tap('button', 'Copy link');
    expect(api.create).toHaveBeenCalledWith('none', 'edit');
  });

  it('spec 117 FR-002: a link from before ticks boxes, and neither is picked', async () => {
    await setup({ api: fakeApi({ load: vi.fn().mockResolvedValue({ ...link, access: 'tick' }) }) });
    expect(screen.getByText('They can tick boxes')).toBeTruthy();
    for (const name of ['Just look', 'Edit']) expect(screen.getByRole('button', { name }).getAttribute('aria-pressed')).toBe('false');
    await tap('button', 'Edit');
    expect(screen.queryByText('They can tick boxes')).toBeNull();
  });

  it('spec 120: movie and recipe lists can be shared to edit too, only with the link', async () => {
    for (const type of ['movie', 'recipe'] as const) {
      const { api } = await setup({ type, publicList: choice({ type }) });
      await tap('button', 'Edit');
      await tap('button', 'Copy link');
      expect(api.create).toHaveBeenCalledWith('none', 'edit');
      cleanup();
    }
  });

  it('spec 117: hidden for a public list and Gift list mode, which keeps its switch', async () => {
    for (const over of [
      { type: 'gift', giftMode: false, publicList: choice({ type: 'gift', on: true }) },
      { type: 'recipe', publicList: choice({ on: true }) },
      { type: 'movie', publicList: choice({ type: 'movie', on: true }) },
    ] as const) {
      await setup(over);
      expect(screen.queryByText('What they can do')).toBeNull();
      expect(screen.queryByRole('switch')).toBeNull();
      cleanup();
    }
    const { api } = await setup({ type: 'gift', giftMode: true, listText: null });
    expect(screen.queryByText('What they can do')).toBeNull();
    expect(screen.getByRole('switch', { name: 'Let guests say “I’m getting this”' }).getAttribute('aria-checked')).toBe('true');
    await tap('button', 'Copy link');
    expect(api.create).toHaveBeenCalledWith('none', 'tick');
  });

  it('spec 117: a link that was public can’t be made one to edit, and says what to do', async () => {
    await setup({ api: fakeApi({ load: vi.fn().mockResolvedValue(link), setOptions: vi.fn().mockRejectedValue({ message: 'access_not_allowed' }) }) });
    await tap('button', 'Edit');
    expect(screen.getByText('This link was public before. To let people edit, stop sharing and make a new link.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Just look' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('Stop sharing asks first', async () => {
    const { api, tracker } = await setup({ api: fakeApi({ load: vi.fn().mockResolvedValue(link) }) });
    await tap('button', 'Stop sharing');
    const dialog = within(screen.getByRole('alertdialog'));
    expect(dialog.getByText('The link will stop working for everyone who has it.')).toBeTruthy();
    await act(async () => void fireEvent.click(dialog.getByRole('button', { name: 'Stop sharing' })));
    expect(api.stop).toHaveBeenCalledWith(token);
    expect(tracker.track).toHaveBeenCalledWith('list_share_stopped', { type: 'classic', hours_active: 5 });
    expect(screen.getByText('No link yet')).toBeTruthy();
  });

  it('spec 117 FR-001: the link made after stopping one to edit starts on Just look', async () => {
    const { api } = await setup({ api: fakeApi({ load: vi.fn().mockResolvedValue({ ...link, access: 'edit' }) }) });
    await tap('button', 'Stop sharing');
    await act(async () => void fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Stop sharing' })));
    expect(screen.getByRole('button', { name: 'Just look' }).getAttribute('aria-pressed')).toBe('true');
    await tap('button', 'Copy link');
    expect(api.create).toHaveBeenCalledWith('none', 'look');
  });

  it('Copy as text; nothing on the list says so', async () => {
    const { api } = await setup();
    await tap('button', 'Copy as text');
    expect(api.copy).toHaveBeenCalledWith('Weekend jobs\n\n☐ Gutters');
    cleanup();
    await setup({ listText: null });
    await tap('button', 'Copy as text');
    expect(screen.getByText('Nothing on the list yet.')).toBeTruthy();
  });

  it('offline: sharing is greyed', async () => {
    const { api } = await setup({ online: false, type: 'recipe', publicList: choice() });
    for (const name of ['Copy link', 'Message', 'Email', 'More']) expect(screen.getByRole('button', { name }).getAttribute('aria-disabled')).toBe('true');
    expect(screen.getByRole('radio', { name: /^Public in Our Cocon/ }).getAttribute('aria-disabled')).toBe('true');
    expect(api.create).not.toHaveBeenCalled();
  });
});

describe('Public in Our Cocon', () => {
  const publicLink = link;
  const pick = (name: RegExp) => tap('radio', name);

  it('FR-001, FR-003: picking it is enough: public as the cocon’s name, with its link, and no end to change', async () => {
    const api = fakeApi();
    const pub = choice();
    const { again } = await setup({ type: 'recipe', publicList: pub, api });
    expect(screen.getByRole('radiogroup', { name: 'Who can see it' })).toBeTruthy();
    expect(screen.getByRole('radio', { name: /^Only with the link/ }).getAttribute('aria-checked')).toBe('true');
    expect(screen.queryByRole('switch')).toBeNull();
    vi.mocked(api.load).mockResolvedValue(publicLink);
    await pick(/^Public in Our Cocon/);
    expect(pub.onChange).toHaveBeenCalledWith({ public: true, name: 'The Demange cocon', about: '' });
    again({ publicList: choice({ on: true, followers: { follows: 0, listed: false }, autoAdd: true }) });
    expect(screen.getByText(url)).toBeTruthy();
    expect(screen.getByRole('radio', { name: /^Public in Our Cocon/ }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByText('The Demange cocon')).toBeTruthy();
    expect(screen.queryByText(/Works until/)).toBeNull();
    expect(screen.getByText('It shows in Lists to follow from 3 recipes.')).toBeTruthy();
    expect(screen.getByText('New recipes join this list by themselves, so they’ll be public too.')).toBeTruthy();
    expect(api.create).not.toHaveBeenCalled();
    await expectAccessible();
  });

  it('Shown as · Change: the name and a line, saved together', async () => {
    const pub = choice({ type: 'gift', on: true, followers: { follows: 2, listed: true } });
    await setup({ type: 'gift', giftMode: false, publicList: pub, api: fakeApi({ load: vi.fn().mockResolvedValue(publicLink) }) });
    expect(screen.getByText('Everyone else can look. Only your family can change it.')).toBeTruthy();
    expect(screen.queryByText(/It shows in Lists to follow/)).toBeNull();
    await tap('button', 'Change');
    fireEvent.change(screen.getByLabelText('Shown as'), { target: { value: ' Les Martin ' } });
    fireEvent.change(screen.getByLabelText(/^A line about it/), { target: { value: 'For the new flat' } });
    await tap('button', 'Save');
    expect(pub.onChange).toHaveBeenCalledWith({ public: true, name: 'Les Martin', about: 'For the new flat' });
    expect(screen.queryByLabelText('Shown as')).toBeNull();
  });

  it('refused words are named, the choice goes back, and Shown as can be changed', async () => {
    const onChange = vi.fn<SharePublic['onChange']>().mockRejectedValueOnce({ message: 'blocked_words', details: 'Rude pie' }).mockResolvedValue(undefined);
    await setup({ type: 'recipe', publicList: choice({ onChange }) });
    await pick(/^Public in Our Cocon/);
    expect(screen.getByRole('alert').textContent).toBe('Please choose other words: “Rude pie”');
    expect(screen.getByRole('radio', { name: /^Only with the link/ }).getAttribute('aria-checked')).toBe('true');
    // The first Change is Shown as's.
    await act(async () => void fireEvent.click(screen.getAllByRole('button', { name: 'Change' })[0] as HTMLElement));
    fireEvent.change(screen.getByLabelText('Shown as'), { target: { value: 'Les Martin' } });
    await tap('button', 'Save');
    expect(onChange).toHaveBeenLastCalledWith({ public: true, name: 'Les Martin', about: '' });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('other refusals say why', async () => {
    for (const [message, text] of [
      ['too_many_public', 'You already have 20 public lists. Make one private first.'],
      ['list_blocked', 'This list can’t be public any more. Write to us in Help & feedback.'],
      ['anything', 'Couldn’t make it public. Try again.'],
    ] as const) {
      await setup({ type: 'movie', publicList: choice({ type: 'movie', onChange: vi.fn().mockRejectedValue({ message }) }) });
      await pick(/^Public in Our Cocon/);
      expect(screen.getByText(text)).toBeTruthy();
      cleanup();
    }
  });

  it('FR-004: private again asks when families follow it, and keeps the link', async () => {
    const pub = choice({ on: true, followers: { follows: 12, listed: true } });
    const { api } = await setup({ type: 'recipe', publicList: pub, api: fakeApi({ load: vi.fn().mockResolvedValue(publicLink) }) });
    await pick(/^Only with the link/);
    expect(pub.onChange).not.toHaveBeenCalled();
    expect(screen.getByText('12 families follow it. They keep their own copy.')).toBeTruthy();
    await tap('button', 'Make it private');
    expect(pub.onChange).toHaveBeenCalledWith({ public: false });
    expect(api.stop).not.toHaveBeenCalled();
    cleanup();
    const alone = choice({ on: true, followers: { follows: 0, listed: true } });
    await setup({ type: 'recipe', publicList: alone, api: fakeApi({ load: vi.fn().mockResolvedValue(publicLink) }) });
    await pick(/^Only with the link/);
    expect(alone.onChange).toHaveBeenCalledWith({ public: false });
  });

  it('FR-004: Stop sharing says the same, and makes it private with its link', async () => {
    const pub = choice({ on: true, followers: { follows: 1, listed: true } });
    const { api } = await setup({ type: 'recipe', publicList: pub, api: fakeApi({ load: vi.fn().mockResolvedValue(publicLink) }) });
    await tap('button', 'Stop sharing');
    const dialog = within(screen.getByRole('alertdialog'));
    expect(dialog.getByText('The link will stop working for everyone who has it. 1 family follows it. They keep their own copy.')).toBeTruthy();
    await act(async () => void fireEvent.click(dialog.getByRole('button', { name: 'Stop sharing' })));
    expect(api.stop).toHaveBeenCalledWith(token);
    expect(pub.onStopped).toHaveBeenCalledOnce();
    expect(pub.onChange).not.toHaveBeenCalled();
  });
});
