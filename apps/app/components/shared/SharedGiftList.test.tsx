// Spec 108 on a shared gift list's guest page (OC-GiftGuest) and the guest's sheet (OC-GiftGive).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { chipInLink, type GiftGuestWrite, type SharedGift, type SharedGiftListResponse } from '@cocon/schemas';
import { ToastProvider } from '../../lib/toast';
import { SharedGiftList, type SharedGiftListProps } from './SharedGiftList';
import { GiftGiveSheet, type GiftGiveSheetProps, type GiftWriteResult } from './GiftGiveSheet';
import { expectAccessible } from '../../test/axe';

vi.mock('react-native', async (actual) => ({ ...(await actual<typeof import('react-native')>()), useWindowDimensions: () => ({ width: 390, height: 844, scale: 2, fontScale: 1 }) }));
vi.mock('expo-linking', () => ({ createURL: (p: string) => `ourcocon://${p}` }));
vi.mock('expo-clipboard', () => ({ setStringAsync: vi.fn() }));

afterEach(() => cleanup());

const id = (n: number) => `${String(n).repeat(8)}-${String(n).repeat(4)}-4${String(n).repeat(3)}-8${String(n).repeat(3)}-${String(n).repeat(12)}`;
const gift = (over: Partial<SharedGift> = {}): SharedGift => ({
  id: id(1),
  name: 'Wooden balance bike',
  price_cents: 12900,
  currency: 'USD',
  shop_url: 'https://lepetitatelier.com/bike',
  shop_name: 'lepetitatelier.com',
  photo: null,
  note: 'Any natural wood one is fine, no need for this exact shop.',
  most_wanted: false,
  tags: [],
  case: 2,
  taken: false,
  held: false,
  taken_by: null,
  mine: null,
  raised_cents: 0,
  chip_in_count: 0,
  ...over,
});
const ways = [
  { id: id(7), app: 'venmo' as const, value: 'gabriel-and-eva' },
  { id: id(8), app: 'paypal' as const, value: 'ourcocon' },
  { id: id(9), app: 'wero' as const, value: '+33 6 12 34 56 78' },
];
const list = (over: Partial<SharedGiftListResponse> = {}): SharedGiftListResponse => ({
  type: 'gift',
  name: 'James’s 1st birthday',
  shared_by: ['Gabriel', 'Eva'],
  can_edit: true,
  access: 'tick',
  duration: 'none',
  expires_at: null,
  event_date: '2027-01-10',
  layout: 'boxes',
  surprise: true,
  gift_mode: true,
  closed: false,
  ways,
  delivery: { name: 'Gabriel & Eva Demange', address: '12 rue des Lilas\n75011 Paris, France', phone: '+33 6 12 34 56 78' },
  gifts: [
    gift(),
    gift({ id: id(2), name: 'Board books, set of 4', price_cents: 3200, most_wanted: true }),
    gift({ id: id(3), name: 'Rainbow stacker', taken: true, taken_by: null }),
    gift({ id: id(4), name: 'Swimming lessons, 10 weeks', price_cents: 18000, shop_url: null, shop_name: null, case: 3, raised_cents: 4500, chip_in_count: 2 }),
  ],
  ...over,
});

function page(over: Partial<SharedGiftListProps> = {}) {
  const props: SharedGiftListProps = {
    list: list(),
    use24h: true,
    today: '2026-12-24',
    onOpen: vi.fn(),
    ...over,
  };
  render(<SharedGiftList {...props} />, { wrapper: ToastProvider });
  return props;
}

const ok = (answer: Partial<GiftWriteResult & { ok: true }>['answer'] = { delivery: null, chipIn: null }): GiftWriteResult => ({ ok: true, answer: answer ?? { delivery: null, chipIn: null } });

function sheet(over: Partial<GiftGiveSheetProps> = {}) {
  const props: GiftGiveSheetProps = {
    gift: gift(),
    list: list(),
    today: '2027-01-02',
    eventLabel: 'Saturday, Jan 10',
    write: vi.fn(async (w: GiftGuestWrite) => (w.op === 'chip_in' ? ok({ delivery: null, chipIn: id(5) }) : ok())),
    refused: vi.fn(),
    onClose: vi.fn(),
    openUrl: vi.fn(async () => true),
    copy: vi.fn(async () => undefined),
    ...over,
  };
  render(<GiftGiveSheet {...props} />, { wrapper: ToastProvider });
  return props;
}

describe('The guest page (FR-002, FR-003)', () => {
  it('shows the date, the banner, most wanted first, and opens a gift when tapped', async () => {
    const props = page();
    expect(screen.getByText('Shared by Gabriel & Eva')).toBeTruthy();
    expect(screen.getByText('Sunday, Jan 10')).toBeTruthy();
    expect(screen.getByText('Gabriel and Eva won’t see who gives what.')).toBeTruthy();
    const items = screen.getAllByRole('listitem');
    expect(items[0]?.textContent).toContain('Board books');
    // No buttons on the cards (2026-12-18): the gift itself opens its sheet.
    expect(screen.queryByRole('button', { name: 'Chip in' })).toBeNull();
    expect(screen.getByText('Taken')).toBeTruthy();
    expect(screen.getByText('$45 of $180')).toBeTruthy();
    fireEvent.click(screen.getByRole('link', { name: /^Wooden balance bike/ }));
    expect(props.onOpen).toHaveBeenCalledWith(expect.objectContaining({ id: id(1) }));
    await expectAccessible();
  });

  it('no banner with Surprise off, and who took a gift', () => {
    page({ list: list({ ways: [], surprise: false, gifts: [gift({ case: 1 }), gift({ id: id(3), case: 1, taken: true, taken_by: 'Mamie' })] }) });
    expect(screen.queryByText(/won’t see who/)).toBeNull();
    expect(screen.getByText('Taken by Mamie')).toBeTruthy();
  });

  it('spec 113: tags filter the page, one at a time; a plain wish list has no banner', async () => {
    page({ list: list({ gift_mode: false, can_edit: false, event_date: null, ways: [], gifts: [gift({ tags: ['Salon'] }), gift({ id: id(2), name: 'Teapot', tags: ['Cuisine'] })] }) });
    expect(screen.queryByText(/won’t see who/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Cuisine' }));
    expect(screen.getAllByRole('listitem').map((x) => x.textContent)).toEqual([expect.stringContaining('Teapot')]);
    fireEvent.click(screen.getByRole('button', { name: 'All' }));
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    await expectAccessible();
  });

  // The browser keeps the page's last copy; one saved before tags existed left the page blank.
  it('spec 113: a copy saved before tags and gift mode existed still shows', () => {
    const { tags: _tags, ...old } = gift();
    const { gift_mode: _mode, ...before } = list({ gifts: [old as SharedGift] });
    page({ list: before as SharedGiftListResponse });
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'All' })).toBeNull();
  });

  it('the guest’s own gifts: “You’re getting it”, “You’re chipping in”', () => {
    page({ list: list({ layout: 'list', gifts: [gift({ taken: true, mine: 'ordered' }), gift({ id: id(2), name: 'Swimming', taken: true, held: true, mine: 'chipping' })] }) });
    expect(screen.getByText('You’re getting it')).toBeTruthy();
    expect(screen.getByText('You’re chipping in')).toBeTruthy();
    expect(screen.queryByText('Taken')).toBeNull();
  });

  it('a view-only link and a closed list say so', () => {
    page({ list: list({ can_edit: false }) });
    expect(screen.getAllByText('View only').length).toBeGreaterThan(0);
    cleanup();
    page({ list: list({ closed: true }) });
    expect(screen.getByText('Closed')).toBeTruthy();
    expect(screen.getByText('Gabriel and Eva closed this list. You can still look, but gifts can’t be taken any more.')).toBeTruthy();
  });
});

describe('The gift’s sheet (changed 2026-12-18)', () => {
  it('spec 113: view only, it opens the shop and holds nothing', () => {
    const props = sheet({ list: list({ gift_mode: false, can_edit: false, ways: [] }) });
    expect(screen.queryByRole('button', { name: /^Buy on/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'See it on lepetitatelier.com' }));
    expect(props.openUrl).toHaveBeenCalledWith('https://lepetitatelier.com/bike');
    expect(props.write).not.toHaveBeenCalled();
  });

  it('holds nothing as it opens; Buy on the shop opens it and holds the gift, then Welcome back!, ordered, Tell, Thank you', async () => {
    const props = sheet({ gift: gift({ case: 1 }), list: list({ ways: [] }), write: vi.fn(async (w: GiftGuestWrite) => (w.op === 'claim' ? ok({ delivery: list().delivery, chipIn: null }) : ok())) });
    await act(async () => undefined);
    expect(props.write).not.toHaveBeenCalled();
    expect(screen.getByText('Note from Gabriel & Eva')).toBeTruthy();
    expect(screen.queryByText('Cancel, it’s not for me')).toBeNull();
    expect(screen.getByText('Tapping holds it for you for an hour, so nobody doubles up.')).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Buy on lepetitatelier.com' })));
    expect(props.openUrl).toHaveBeenCalledWith('https://lepetitatelier.com/bike');
    expect(props.write).toHaveBeenCalledWith({ op: 'claim', gift: id(1) });
    expect(screen.getByText('Welcome back!')).toBeTruthy();
    expect(screen.getByText('Did you order it on lepetitatelier.com?')).toBeTruthy();
    expect(screen.getByText('Gabriel & Eva Demange')).toBeTruthy();
    expect(screen.getByText('It stays yours for 1 hour until you confirm. After that, it’s free for others again.')).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Yes, it’s ordered' })));
    expect(props.write).toHaveBeenCalledWith({ op: 'confirm', gift: id(1) });
    expect(screen.getByText('Let them know it’s coming')).toBeTruthy();
    expect(screen.getByText('To keep the surprise, they see who it’s from after Saturday, Jan 10.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/Your name/), { target: { value: 'Mamie Claire' } });
    fireEvent.change(screen.getByLabelText(/Tracking link or number/), { target: { value: '1Z999' } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Send to Gabriel & Eva' })));
    expect(props.write).toHaveBeenCalledWith({ op: 'tell', gift: id(1), chip_in: null, name: 'Mamie Claire', contact: '', tracking: '1Z999', message: '' });
    expect(screen.getByText('Thank you!')).toBeTruthy();
    expect(screen.getByText('Wooden balance bike is yours. Gabriel & Eva get your note after Saturday, Jan 10.')).toBeTruthy();
  });

  it('someone else got there first: says so and closes', async () => {
    const props = sheet({ gift: gift({ case: 1 }), write: vi.fn(async () => ({ ok: false, reason: 'taken' }) as GiftWriteResult) });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Buy on lepetitatelier.com' })));
    expect(props.refused).toHaveBeenCalledWith('taken');
    expect(props.onClose).toHaveBeenCalled();
  });

  it('someone else has it: why, and nothing to tap', () => {
    sheet({ gift: gift({ taken: true, held: true }) });
    expect(screen.getByText('Someone is getting this right now. If they don’t follow through, it’s free again within the hour.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Chip in' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Buy on/ })).toBeNull();
    cleanup();
    sheet({ gift: gift({ case: 3, shop_url: null, price_cents: 18000, raised_cents: 18000 }) });
    expect(screen.getByText('Guests have chipped in the whole price.')).toBeTruthy();
    cleanup();
    sheet({ list: list({ closed: true }) });
    expect(screen.getByText('Gabriel & Eva closed this list, so gifts can’t be taken any more.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Chip in' })).toBeNull();
  });

  it('their own gift: “You’re getting it” with Undo', async () => {
    const props = sheet({ gift: gift({ taken: true, mine: 'ordered' }) });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Undo: you’re no longer getting Wooden balance bike' })));
    expect(props.write).toHaveBeenCalledWith({ op: 'release', gift: id(1) });
    expect(props.onClose).toHaveBeenCalled();
  });

  it('case 4: “I’m getting this” marks it and asks who it’s from', async () => {
    const props = sheet({ gift: gift({ case: 4, shop_url: null, shop_name: null }), list: list({ ways: [] }) });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'I’m getting this' })));
    expect(props.write).toHaveBeenCalledWith({ op: 'claim', gift: id(1) });
    expect(screen.getByText('Let them know it’s coming')).toBeTruthy();
    expect(screen.queryByLabelText(/Tracking/)).toBeNull();
  });
});

describe('Chipping in (FR-005, SC-004)', () => {
  it('Chip in holds the gift and opens its own page; back lets it go', async () => {
    const props = sheet();
    expect(screen.getByRole('button', { name: 'Buy on lepetitatelier.com' })).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Chip in' })));
    expect(props.write).toHaveBeenCalledWith({ op: 'chip_hold', gift: id(1) });
    expect(screen.getByText('How much?')).toBeTruthy();
    expect(screen.getByText('It’s held for you for 1 hour while you send it. After that, others can chip in again.')).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Back' })));
    expect(props.write).toHaveBeenLastCalledWith({ op: 'release', gift: id(1) });
  });

  it('every button and link carries the amount shown, for 25%, 50%, Full and Other in $ and %', async () => {
    const props = sheet({ gift: gift({ case: 3, shop_url: null, shop_name: null }), initialStep: 'chip' });
    const venmo = (amount: number) => chipInLink(ways[0] as (typeof ways)[number], { amount, currency: 'USD', note: 'Wooden balance bike' });
    const check = async (shown: string, amount: number) => {
      expect(screen.getAllByText(shown).length).toBeGreaterThan(0);
      expect(screen.getByRole('button', { name: `I’ve sent ${shown}` })).toBeTruthy();
      await act(async () => fireEvent.click(screen.getByRole('button', { name: `Open Venmo with ${shown}` })));
      expect(props.openUrl).toHaveBeenLastCalledWith(venmo(amount));
    };
    await check('$32', 32);
    expect(screen.getByText('25% of $129')).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: '50%' })));
    await check('$65', 65);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Full' })));
    await check('$129', 129);
    expect(screen.getByText('the full price')).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Other' })));
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '20' } });
    await check('$20', 20);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: '%' })));
    fireEvent.change(screen.getByLabelText('Percent of the price'), { target: { value: '10' } });
    await check('$13', 13);
    expect(screen.getByText('Venmo and PayPal open with $13 and a note filled in. For Wero, send $13 to this number from your bank’s app. Cocon never handles the money.')).toBeTruthy();
  });

  it('“All that’s left” once people chipped in; “I’ve sent” records it and asks who it’s from', async () => {
    const props = sheet({ gift: gift({ case: 3, shop_url: null, shop_name: null, price_cents: 18000, raised_cents: 4500, chip_in_count: 2 }), initialStep: 'chip' });
    expect(screen.getByText('$45 of $180 · 2 people chipped in')).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'All that’s left' })));
    expect(screen.getByText('all that’s left')).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Copy Wero' })));
    expect(props.copy).toHaveBeenCalledWith('+33 6 12 34 56 78');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'I’ve sent $135' })));
    expect(props.write).toHaveBeenCalledWith({ op: 'chip_in', gift: id(1), amount_cents: 13500, currency: 'USD', app: 'wero', share: 'full' });
    expect(screen.getByText('Thanks for chipping in!')).toBeTruthy();
    expect(screen.queryByLabelText(/Tracking/)).toBeNull();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Skip' })));
    expect(screen.getByText('Your part is counted on the gift.')).toBeTruthy();
  });

  it('a payment link that doesn’t open leaves its value with Copy', async () => {
    const props = sheet({ gift: gift({ case: 3, shop_url: null }), initialStep: 'chip', openUrl: vi.fn(async () => Promise.reject(new Error('no'))) });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Open Venmo with $32' })));
    expect(props.refused).toHaveBeenCalledWith('open_failed');
    expect(screen.getByRole('button', { name: 'Copy Venmo' })).toBeTruthy();
    expect(screen.getByText('@gabriel-and-eva')).toBeTruthy();
  });
});
