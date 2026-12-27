// Spec 107 in the app (OC-Gifts, OC-GiftAdd, OC-GiftChipInWays): the gift list page (FR-003),
// adding a gift from a link with only the picked photo stored (FR-004, FR-005, SC-005), the gift's
// options (FR-006) and the ways to chip in (FR-008).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Linking } from 'react-native';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import type { StoredGift, StoredList } from '@cocon/data';
import { fakeTracker, flush, gabriel, notFollowed } from '../../test/fakes';
import { render } from '../../test/render';
import { expectAccessible } from '../../test/axe';
import { ToastProvider } from '../../lib/toast';
import { ChipInWays } from './ChipInWays';
import { GiftForm, type GiftFormIO, type GiftFormProps } from './GiftForm';
import { GiftList, type GiftListProps } from './GiftList';

vi.mock('expo-image-picker', () => ({}));
vi.mock('expo-image-manipulator', () => ({ ImageManipulator: {}, SaveFormat: { JPEG: 'jpeg' } }));
let uuid = 0;
vi.mock('expo-crypto', () => ({ randomUUID: () => `00000000-0000-4000-8000-${String(++uuid).padStart(12, '0')}` }));

afterEach(cleanup);

const listId = '00000000-0000-4000-8000-000000000001';
const list = (settings: Record<string, unknown> = {}): StoredList => ({
  id: listId,
  type: 'gift',
  name: 'Léa’s 7th birthday',
  visibility: 'family',
  body: '',
  settings: { event_date: '2027-01-10', ...settings },
  edited_by: gabriel.user_id,
  edited_at: '2026-12-16T10:00:00Z',
  edited_via_link: false,
  ...notFollowed,
  created_by: gabriel.user_id,
  created_at: '2026-12-15T10:00:00Z',
  source: 'app',
});
const gift = (n: number, over: Partial<StoredGift> = {}): StoredGift => ({
  id: `00000000-0000-4000-8000-0000000001${String(n).padStart(2, '0')}`,
  list_id: listId,
  name: `Gift ${n}`,
  price_cents: null,
  currency: null,
  shop_url: null,
  shop_name: null,
  photo_path: null,
  note: '',
  most_wanted: false,
  chip_in: true,
  tags: [],
  position: n,
  created_by: gabriel.user_id,
  created_at: '2026-12-16T10:00:00Z',
  updated_at: '2026-12-16T10:00:00Z',
  source: 'app',
  ...over,
});

describe('Gift list page (spec 107 FR-003)', () => {
  const setup = (over: Partial<GiftListProps> = {}) => {
    const props: GiftListProps = {
      list: list(),
      gifts: [gift(1), gift(2, { most_wanted: true, price_cents: 12900, currency: 'USD', shop_name: 'LEGO' })],
      photoUrls: {},
      tracker: fakeTracker(),
      today: '2026-12-24',
      online: true,
      onBack: vi.fn(),
      onShare: vi.fn(),
      onSettings: vi.fn(),
      onAdd: vi.fn(),
      onEdit: vi.fn(),
      onDelete: vi.fn(),
      ...over,
    };
    render(<GiftList {...props} />, { wrapper: ToastProvider });
    return props;
  };

  it('eyebrow, title, date and count, Surprise callout, filters; most wanted first; Add an item', async () => {
    const props = setup();
    expect(screen.getByText('Gift list')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Léa’s 7th birthday', level: 1 })).toBeTruthy();
    expect(screen.getByText('Sun, Jan 10 · 2 ideas')).toBeTruthy();
    expect(screen.getByText('You’ll see who took what after Sun, Jan 10, or once you close the list.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'All' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Still needed' })).toBeTruthy();
    const items = screen.getAllByRole('listitem');
    expect(items[0]?.textContent).toContain('Gift 2');
    expect(items[0]?.textContent).toContain('Most wanted');
    expect(items[0]?.textContent).toContain('$129');
    fireEvent.click(screen.getByRole('button', { name: 'Add an item' }));
    expect(props.onAdd).toHaveBeenCalledOnce();
    await expectAccessible();
  });

  it('spec 113 FR-010: tapping an item opens its sheet: see it on the shop, edit or delete', async () => {
    const open = vi.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const props = setup({ gifts: [gift(1, { shop_url: 'https://www.lego.com/x', price_cents: 12900, currency: 'USD', note: 'The blue one' }), gift(2)] });
    fireEvent.click(screen.getByText('Gift 1'));
    expect(props.onEdit).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Gift 1' })).toBeTruthy();
    expect(screen.getByText('$129 · lego.com')).toBeTruthy();
    expect(screen.getByText('The blue one')).toBeTruthy();
    await expectAccessible();
    fireEvent.click(screen.getByRole('button', { name: 'See it on lego.com' }));
    expect(open).toHaveBeenCalledWith('https://www.lego.com/x');
    fireEvent.click(screen.getByRole('button', { name: 'Edit item' }));
    await waitFor(() => expect(props.onEdit).toHaveBeenCalledWith(expect.objectContaining({ name: 'Gift 1' })));
    expect(props.onDelete).not.toHaveBeenCalled();
    // No link: no shop button.
    fireEvent.click(screen.getByText('Gift 2'));
    expect(screen.queryByRole('button', { name: /^See it on/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Delete item' }));
    await waitFor(() => expect(props.onDelete).toHaveBeenCalledWith(expect.objectContaining({ name: 'Gift 2' })));
    expect(props.onEdit).toHaveBeenCalledOnce();
    open.mockRestore();
  });

  it('spec 113 FR-010: closed without a choice, nothing happens; offline, Delete item is off; Taken shows as on the card', async () => {
    const claim = { id: listId, list_id: listId, gift_id: gift(1).id, status: 'ordered' as const, held_until: null, guest_name: null, guest_contact: null, tracking: null, message: null, revealed: false, created_at: '2026-12-16T10:00:00Z' };
    const props = setup({ online: false, activity: { claims: [claim], chipIns: [] } });
    fireEvent.click(screen.getByText('Gift 1'));
    expect(screen.getAllByText('Taken')).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Delete item' }).getAttribute('aria-disabled')).toBe('true');
    const close = screen.getAllByRole('button', { name: 'Close' }).at(-1);
    if (close) fireEvent.click(close);
    await flush();
    expect(props.onEdit).not.toHaveBeenCalled();
    expect(props.onDelete).not.toHaveBeenCalled();
  });

  it('Surprise turned off before (spec 107): no callout; nothing yet: the empty line', () => {
    setup({ list: list({ surprise: false }), gifts: [] });
    expect(screen.queryByText('You’ll see who took what after Sun, Jan 10, or once you close the list.')).toBeNull();
    expect(screen.getByText('Nothing on the list yet.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Still needed' })).toBeNull();
  });

  it('List layout: rows; offline: Add an item and List settings are off; loading and not found', () => {
    const props = setup({ list: list({ layout: 'list' }), online: false });
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Add an item' }).getAttribute('aria-disabled')).toBe('true');
    expect(screen.getByRole('button', { name: 'List settings' }).getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Add an item' }));
    expect(props.onAdd).not.toHaveBeenCalled();
    cleanup();
    setup({ gifts: undefined });
    expect(screen.getByRole('progressbar', { name: 'Loading the list' })).toBeTruthy();
    cleanup();
    setup({ list: null });
    expect(screen.getByText('This list isn’t here any more.')).toBeTruthy();
  });

  it('spec 113: no date, or a date that has passed: nothing to keep secret', () => {
    setup({ list: list({ event_date: null }) });
    expect(screen.queryByText(/^You’ll see who took what/)).toBeNull();
    cleanup();
    setup({ list: list({ event_date: '2026-12-23' }) });
    expect(screen.queryByText(/^You’ll see who took what/)).toBeNull();
  });

  it('spec 113: a plain wish list has no date, guests or Still needed; its tags filter it', async () => {
    const claim = { id: listId, list_id: listId, gift_id: gift(1).id, status: 'ordered' as const, held_until: null, guest_name: null, guest_contact: null, tracking: null, message: null, revealed: true, created_at: '2026-12-16T10:00:00Z' };
    setup({
      list: list({ gift_mode: false }),
      gifts: [gift(1, { tags: ['Salon'] }), gift(2, { tags: ['Cuisine', 'Salon'] }), gift(3)],
      activity: { claims: [claim], chipIns: [] },
    });
    expect(screen.getByText('Wish list')).toBeTruthy();
    expect(screen.getByText('3 ideas')).toBeTruthy();
    expect(screen.queryByText('Taken')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Still needed' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Cuisine' }));
    expect(screen.getAllByRole('listitem').map((x) => x.textContent)).toEqual([expect.stringContaining('Gift 2')]);
    fireEvent.click(screen.getByRole('button', { name: 'Salon' }));
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'All' }));
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    await expectAccessible();
  });

  it('spec 113: items saved on the phone before tags existed show, with no tag filter (they crashed the app)', () => {
    const { tags: _tags, ...saved } = gift(1);
    setup({ gifts: [saved as StoredGift, gift(2, { tags: ['Salon'] })] });
    expect(screen.getByText('Gift 1')).toBeTruthy();
    fireEvent.click(screen.getByText('Salon'));
    expect(screen.queryByText('Gift 1')).toBeNull();
    expect(screen.getByText('Gift 2')).toBeTruthy();
  });

  it('the gifts fail to load: Try again', () => {
    const onRetry = vi.fn();
    setup({ gifts: undefined, failed: true, onRetry });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledOnce();
  });
});

const shopA = 'https://shop.example/a.jpg';
const shopB = 'https://shop.example/b.jpg';

function io(over: Partial<GiftFormIO> = {}): GiftFormIO {
  return {
    preview: vi.fn(async () => ({
      ok: true as const,
      preview: { name: 'LEGO Friends Heartlake City School', price_cents: 12900, currency: 'USD', shop_name: 'LEGO', images: [shopA, shopB] },
    })),
    shopPhoto: vi.fn(async () => new Uint8Array([1, 2, 3])),
    pickPhoto: vi.fn(async () => null),
    preparePhoto: vi.fn(async () => ({ uri: 'file:///own.jpg', bytes: new Uint8Array([9]) })),
    newPath: () => `fam/${listId}/new.jpg`,
    upload: vi.fn(async () => true),
    remove: vi.fn(async () => undefined),
    ...over,
  };
}

describe('Add a gift (spec 107 FR-004–FR-006)', () => {
  const setup = (over: Partial<GiftFormProps> = {}) => {
    const tracker = fakeTracker();
    const props: GiftFormProps = {
      list: list({ ways: [{ id: '00000000-0000-4000-8000-0000000000aa', app: 'paypal', value: 'gabdem' }] }),
      io: io(),
      tracker,
      online: true,
      save: vi.fn(async () => undefined),
      onClose: vi.fn(),
      ...over,
    };
    render(<GiftForm {...props} />, { wrapper: ToastProvider });
    return { props, tracker };
  };

  it('SC-005: a pasted link fills the gift; only the picked shop photo is stored', async () => {
    const { props, tracker } = setup();
    fireEvent.change(screen.getByLabelText('Link to the product'), { target: { value: 'https://shop.example/p/41682' } });
    await waitFor(() => expect(screen.getByText('Filled in from the shop. Check it looks right.')).toBeTruthy());
    expect(props.io.preview).toHaveBeenCalledWith('https://shop.example/p/41682');
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('LEGO Friends Heartlake City School');
    expect((screen.getByLabelText('Price') as HTMLInputElement).value).toBe('129');
    expect((screen.getByLabelText('Shop') as HTMLInputElement).value).toBe('LEGO');
    expect(screen.getByText('From the shop')).toBeTruthy();

    // The second shop photo, then save.
    fireEvent.click(screen.getByRole('radio', { name: 'Shop photo 2' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await flush();
    expect(props.io.shopPhoto).toHaveBeenCalledTimes(1);
    expect(props.io.shopPhoto).toHaveBeenCalledWith(shopB);
    expect(props.io.upload).toHaveBeenCalledTimes(1);
    expect(props.save).toHaveBeenCalledWith({
      name: 'LEGO Friends Heartlake City School',
      price_cents: 12900,
      currency: 'USD',
      shop_url: 'https://shop.example/p/41682',
      shop_name: 'LEGO',
      photo_path: `fam/${listId}/new.jpg`,
      note: '',
      most_wanted: false,
      chip_in: true,
      tags: [],
    });
    expect(tracker.track).toHaveBeenCalledWith('gift_added', { from_link: true, filled: ['name', 'price', 'photo'], photo: 'shop' });
    expect(props.onClose).toHaveBeenCalledOnce();
  });

  it('Paste link with no link yet; Fetch again and Open link once there is one', async () => {
    const openUrl = vi.fn();
    const { props } = setup({ io: io({ paste: vi.fn(async () => ' shop.example/p/41682 '), openUrl }) });
    expect(screen.queryByRole('button', { name: 'Open link' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Paste link' }));
    await waitFor(() => expect(screen.getByText('Filled in from the shop. Check it looks right.')).toBeTruthy());
    expect((screen.getByLabelText('Link to the product') as HTMLInputElement).value).toBe('shop.example/p/41682');
    expect(props.io.preview).toHaveBeenCalledWith('https://shop.example/p/41682');
    expect(screen.queryByRole('button', { name: 'Paste link' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Fetch again' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Open link' }));
    expect(openUrl).toHaveBeenCalledWith('https://shop.example/p/41682');
  });

  it('Open link opens the shop with the phone’s own Linking, and says so when it can’t (it crashed the app)', async () => {
    // React Native's openURL reads `this`: called off Linking it threw.
    const seen: unknown[] = [];
    const open = vi.spyOn(Linking, 'openURL').mockImplementation(function (this: unknown) {
      seen.push(this);
      return Promise.reject(new Error('no app'));
    });
    setup({ gift: gift(4, { shop_url: 'https://shop.example/p/4' }) });
    fireEvent.click(screen.getByRole('button', { name: 'Open link' }));
    expect(open).toHaveBeenCalledWith('https://shop.example/p/4');
    expect(seen).toEqual([Linking]);
    await waitFor(() => expect(screen.getByText("Couldn't open that link")).toBeTruthy());
    open.mockRestore();
  });

  it('spec 113: a page that gives only some of it says so', async () => {
    setup({ io: io({ preview: vi.fn(async () => ({ ok: true as const, preview: { name: 'Lampe Tay', price_cents: null, currency: null, shop_name: 'Kave Home', images: [] } })) }) });
    fireEvent.change(screen.getByLabelText('Link to the product'), { target: { value: 'https://shop.example/p/1' } });
    await waitFor(() => expect(screen.getByText('Filled in what the shop shares. Add the rest yourself.')).toBeTruthy());
  });

  it('spec 113: tags are picked from the list’s or added, written as the list writes them', async () => {
    const { props } = setup({ list: list({ gift_mode: false }), gift: gift(5, { tags: ['Salon'] }), tags: ['Cuisine', 'Salon'] });
    // A plain wish list has no chip in, and its note isn't for guests.
    expect(screen.queryByRole('switch', { name: 'Let guests chip in' })).toBeNull();
    expect(screen.getByLabelText('Note')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Salon' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Salon' }));
    const field = screen.getByLabelText(/^Tags/);
    fireEvent.change(field, { target: { value: 'cuisine' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add tag' }));
    expect(screen.getByRole('button', { name: 'Cuisine' }).getAttribute('aria-pressed')).toBe('true');
    // Typed but not added: saved with the item.
    fireEvent.change(field, { target: { value: ' Entrée ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await flush();
    expect(props.save).toHaveBeenCalledWith(expect.objectContaining({ tags: ['Cuisine', 'Entrée'] }));
  });

  it('the page can’t be read: the failed callout, the event, and the gift typed by hand', async () => {
    const { props, tracker } = setup({ io: io({ preview: vi.fn(async () => ({ ok: false as const, reason: 'blocked' as const })) }) });
    fireEvent.change(screen.getByLabelText('Link to the product'), { target: { value: 'https://shop.example/p/1' } });
    await waitFor(() => expect(screen.getByText("We couldn't read that page. Add the details yourself.")).toBeTruthy());
    expect(tracker.track).toHaveBeenCalledWith('gift_preview_failed', { reason: 'blocked' });
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Roller skates' } });
    fireEvent.click(screen.getByRole('switch', { name: 'Most wanted' }));
    fireEvent.click(screen.getByRole('switch', { name: 'Let guests chip in' }));
    expect(screen.getByText('Only this item: guests can only buy it.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await flush();
    expect(props.io.upload).not.toHaveBeenCalled();
    expect(props.save).toHaveBeenCalledWith(expect.objectContaining({ name: 'Roller skates', photo_path: null, most_wanted: true, chip_in: false }));
    expect(tracker.track).toHaveBeenCalledWith('gift_added', { from_link: true, filled: [], photo: 'none' });
  });

  it('while the page is read: the callout, the photo skeleton, Save waits', async () => {
    let answer: (r: Awaited<ReturnType<GiftFormIO['preview']>>) => void = () => undefined;
    setup({ io: io({ preview: vi.fn(() => new Promise<Awaited<ReturnType<GiftFormIO['preview']>>>((resolve) => (answer = resolve))) }) });
    fireEvent.change(screen.getByLabelText('Link to the product'), { target: { value: 'https://shop.example/p/1' } });
    expect(screen.getByText('Looking at the page for the photo and price…')).toBeTruthy();
    expect(screen.getByTestId('gift-photo-skeleton')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save' }).getAttribute('aria-disabled')).toBe('true');
    answer({ ok: false, reason: 'timeout' });
    await waitFor(() => expect(screen.queryByTestId('gift-photo-skeleton')).toBeNull());
  });

  it('the photo hint shows only with several photos to choose from', async () => {
    const hint = 'Tap a photo from the shop to use it, or add your own. Only the one you pick is kept.';
    setup();
    expect(screen.queryByText(hint)).toBeNull();
    fireEvent.change(screen.getByLabelText('Link to the product'), { target: { value: 'https://shop.example/p/41682' } });
    await waitFor(() => expect(screen.getByText(hint)).toBeTruthy());
    cleanup();
    const one = { name: 'Lamp', price_cents: null, currency: null, shop_name: null, images: [shopA] };
    setup({ io: io({ preview: vi.fn(async () => ({ ok: true as const, preview: one })) }) });
    fireEvent.change(screen.getByLabelText('Link to the product'), { target: { value: 'https://shop.example/p/41682' } });
    await waitFor(() => expect(screen.getByRole('radio', { name: 'Shop photo 1' })).toBeTruthy());
    expect(screen.queryByText(hint)).toBeNull();
  });

  it('spec 113 FR-009: Paste takes the copied picture through the crop; nothing copied, or not allowed, says so', async () => {
    const pastePhoto = vi.fn<NonNullable<GiftFormIO['pastePhoto']>>().mockResolvedValueOnce(null).mockRejectedValueOnce(new Error('denied')).mockResolvedValue({ uri: 'file:///copied.jpg', width: 800, height: 600 });
    const { props, tracker } = setup({ io: io({ pastePhoto }) });
    const none = 'No picture to paste. Copy one first, and allow pasting if asked.';
    fireEvent.click(screen.getByRole('button', { name: 'Paste a copied picture' }));
    await waitFor(() => expect(screen.getByText(none)).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Paste a copied picture' }));
    await flush();
    expect(screen.getByText(none)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Lamp' } });
    fireEvent.click(screen.getByRole('button', { name: 'Paste a copied picture' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Use photo' }));
    await flush();
    expect(props.io.preparePhoto).toHaveBeenCalledWith('file:///copied.jpg', expect.anything());
    expect(screen.getByRole('radio', { name: 'Your photo' }).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await flush();
    expect(props.save).toHaveBeenCalledWith(expect.objectContaining({ name: 'Lamp', photo_path: `fam/${listId}/new.jpg` }));
    expect(tracker.track).toHaveBeenCalledWith('gift_added', { from_link: false, filled: [], photo: 'own' });
  });

  it('spec 113 FR-009: a picture pasted with the keyboard opens the crop; listening stops with the form', async () => {
    let paste: (photo: { uri: string; width: number; height: number }) => void = () => undefined;
    const stop = vi.fn();
    const onPhotoPasted = vi.fn((use: typeof paste) => {
      paste = use;
      return stop;
    });
    setup({ io: io({ onPhotoPasted }) });
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Lamp' } });
    expect(onPhotoPasted).toHaveBeenCalledOnce();
    act(() => paste({ uri: 'file:///copied.jpg', width: 800, height: 600 }));
    expect(await screen.findByRole('button', { name: 'Use photo' })).toBeTruthy();
    expect(stop).not.toHaveBeenCalled();
    cleanup();
    expect(stop).toHaveBeenCalledOnce();
  });

  it('offline: Save and Upload are off', () => {
    setup({ online: false });
    expect(screen.getByRole('button', { name: 'Save' }).getAttribute('aria-disabled')).toBe('true');
    expect(screen.getByRole('button', { name: 'Add your own photo' }).getAttribute('aria-disabled')).toBe('true');
  });

  it('not a link; a name is needed; a bad price is refused', async () => {
    const { props } = setup();
    fireEvent.change(screen.getByLabelText('Link to the product'), { target: { value: 'lego' } });
    fireEvent.blur(screen.getByLabelText('Link to the product'));
    expect(screen.getByText("That doesn't look like a link.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Price'), { target: { value: 'abc' } });
    expect(screen.getByText('Type a price, like 129 or 129.99.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await flush();
    expect(screen.getByText('Give it a name.')).toBeTruthy();
    expect(props.save).not.toHaveBeenCalled();
    await expectAccessible();
  });

  it('the price’s currency is picked beside it (2026-12-18)', async () => {
    const { props } = setup();
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Bike' } });
    fireEvent.change(screen.getByLabelText('Price'), { target: { value: '129' } });
    fireEvent.click(screen.getByRole('button', { name: /^Currency/ }));
    fireEvent.click(screen.getByRole('button', { name: /^GBP/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await flush();
    expect(props.save).toHaveBeenCalledWith(expect.objectContaining({ price_cents: 12900, currency: 'GBP' }));
  });

  it('chip in starts from the list: same as the list (off) without a way', () => {
    setup({ list: list() });
    expect(screen.getByRole('switch', { name: 'Let guests chip in' }).getAttribute('aria-checked')).toBe('false');
    expect(screen.getByText('Same as the list (off). Guests can only buy it.')).toBeTruthy();
  });

  it('editing: the shop photo that won’t copy keeps the old one, with the toast', async () => {
    const stored = gift(3, { photo_path: 'fam/old.jpg', shop_url: 'https://shop.example/p/3' });
    const { props } = setup({ gift: stored, photoUri: 'https://signed/old.jpg', io: io({ shopPhoto: vi.fn(async () => null) }) });
    // Leaving the stored link doesn't read it again; Fetch again does, for the shop's photos.
    fireEvent.blur(screen.getByLabelText('Link to the product'));
    expect(props.io.preview).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Fetch again' }));
    expect(props.io.preview).toHaveBeenCalledWith('https://shop.example/p/3');
    await waitFor(() => expect(screen.getByText('Filled in from the shop. Check it looks right.')).toBeTruthy());
    fireEvent.click(screen.getByRole('radio', { name: 'Shop photo 1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await flush();
    expect(props.save).toHaveBeenCalledWith(expect.objectContaining({ name: 'Gift 3', photo_path: 'fam/old.jpg' }));
    expect(props.io.remove).not.toHaveBeenCalled();
    expect(screen.getByText("The photo didn't upload. The item was saved without it.")).toBeTruthy();
  });
});

describe('Ways to chip in (spec 107 FR-008)', () => {
  it('add PayPal from the picker; its name is checked and saved when left; remove saves', async () => {
    const tracker = fakeTracker();
    const save = vi.fn(async () => undefined);
    render(<ChipInWays list={list()} online tracker={tracker} onBack={vi.fn()} save={save} />, { wrapper: ToastProvider });
    expect(screen.getByRole('heading', { name: 'Ways to chip in', level: 1 })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add a way' }));
    // Custom first, then by region (2026-12-18).
    const picker = screen.getAllByRole('button').filter((b) => /Any app with a pay link|Everywhere|United States/.test(b.textContent ?? ''));
    expect(picker.map((b) => b.textContent)).toEqual(['CCustomAny app with a pay link', 'PPayPalEverywhere', 'VVenmoUnited States', 'ZZelleUnited States']);
    fireEvent.click(screen.getByRole('button', { name: /PayPal/ }));

    const field = screen.getByLabelText('PayPal.Me name');
    fireEvent.change(field, { target: { value: 'gab dem' } });
    fireEvent.blur(field);
    expect(screen.getByText('Use letters, numbers, dots, dashes or underscores, up to 40.')).toBeTruthy();
    expect(save).not.toHaveBeenCalled();

    fireEvent.change(field, { target: { value: 'gabdem' } });
    fireEvent.blur(field);
    await flush();
    expect(save).toHaveBeenCalledWith([expect.objectContaining({ app: 'paypal', value: 'gabdem' })]);
    expect(tracker.track).toHaveBeenCalledWith('chip_in_way_added', { app: 'paypal', kind: 'fill' });

    // PayPal is added: greyed in the picker; Custom can repeat.
    fireEvent.click(screen.getByRole('button', { name: 'Add another way' }));
    expect(screen.getByRole('button', { name: /^PayPal/ }).getAttribute('aria-disabled')).toBe('true');
    expect(screen.getByText('Added')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Custom/ }));
    expect(screen.getByRole('button', { name: 'Remove Custom' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Remove PayPal' }));
    await flush();
    expect(save).toHaveBeenLastCalledWith([]);
    expect(tracker.track).toHaveBeenCalledWith('chip_in_way_removed', { app: 'paypal', kind: 'fill' });
    await expectAccessible();
  });
});

describe('Ways to chip in: states', () => {
  it('loading, gone, and offline', () => {
    const base = { online: true, tracker: fakeTracker(), onBack: vi.fn(), save: vi.fn(async () => undefined) };
    render(<ChipInWays {...base} list={undefined} />, { wrapper: ToastProvider });
    expect(screen.getByRole('progressbar', { name: 'Loading the ways to chip in' })).toBeTruthy();
    cleanup();
    render(<ChipInWays {...base} list={null} />, { wrapper: ToastProvider });
    expect(screen.getByText('This list isn’t here any more.')).toBeTruthy();
    cleanup();
    render(<ChipInWays {...base} online={false} list={list({ ways: [{ id: '00000000-0000-4000-8000-0000000000aa', app: 'bizum', value: '612345678' }] })} />, { wrapper: ToastProvider });
    expect(screen.getByRole('button', { name: 'Add another way' }).getAttribute('aria-disabled')).toBe('true');
    expect(screen.getByRole('button', { name: 'Remove Bizum' }).getAttribute('aria-disabled')).toBe('true');
  });
});

