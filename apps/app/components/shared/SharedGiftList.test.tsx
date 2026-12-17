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
  case: 2,
  taken: false,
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
  duration: 'none',
  expires_at: null,
  event_date: '2027-01-10',
  layout: 'boxes',
  surprise: true,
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
    frame: { address: 'app.ourcocon.com/l/k7Hq2m', addressLabel: 'Page address: app.ourcocon.com/l/k7Hq2m' },
    list: list(),
    use24h: true,
    onGive: vi.fn(),
    onUndo: vi.fn(),
    pending: null,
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
  it('shows the date, the banner, most wanted first, and each gift’s button', async () => {
    page();
    expect(screen.getByText('Shared by Gabriel & Eva')).toBeTruthy();
    expect(screen.getByText('Sunday, Jan 10')).toBeTruthy();
    expect(screen.getByText('Buy a gift or chip in towards one. Gabriel and Eva won’t see who.')).toBeTruthy();
    const items = screen.getAllByRole('listitem');
    expect(items[0]?.textContent).toContain('Board books');
    expect(screen.getAllByRole('button', { name: 'Buy or chip in' })).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Chip in' })).toBeTruthy();
    expect(screen.getByText('Taken')).toBeTruthy();
    expect(screen.getByText('$45 of $180')).toBeTruthy();
    await expectAccessible();
  });

  it('with chipping in off: “I’m getting this”, and who took a gift when Surprise is off', () => {
    page({
      list: list({ ways: [], surprise: false, gifts: [gift({ case: 1 }), gift({ id: id(2), case: 4, shop_url: null }), gift({ id: id(3), case: 1, taken: true, taken_by: 'Mamie' })] }),
    });
    expect(screen.getByText('Tap “I’m getting this” so nobody doubles up.')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'I’m getting this' })).toHaveLength(2);
    expect(screen.getByText('Taken by Mamie')).toBeTruthy();
  });

  it('FR-008: the guest’s own gift reads “You’re getting it · Undo”', () => {
    const props = page({ list: list({ gifts: [gift({ taken: true, mine: 'ordered' })] }) });
    fireEvent.click(screen.getByRole('button', { name: 'Undo: you’re no longer getting Wooden balance bike' }));
    expect(props.onUndo).toHaveBeenCalled();
  });

  it('as rows, with Undo as a link', () => {
    const props = page({ list: list({ layout: 'list', gifts: [gift({ taken: true, mine: 'held' }), gift({ id: id(2) })] }) });
    expect(screen.getByText('You’re getting it')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Undo/ }));
    expect(props.onUndo).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Buy or chip in' }));
    expect(props.onGive).toHaveBeenCalledWith(expect.objectContaining({ id: id(2) }));
  });

  it('a view-only link has no buttons', () => {
    page({ list: list({ can_edit: false }) });
    expect(screen.queryByRole('button', { name: 'Buy or chip in' })).toBeNull();
    expect(screen.getAllByText('View only').length).toBeGreaterThan(0);
  });
});

describe('The buy flow (FR-004)', () => {
  it('holds the gift as the sheet opens, then the shop, Welcome back!, ordered, Tell, Thank you', async () => {
    const props = sheet({ gift: gift({ case: 1 }), list: list({ ways: [] }) });
    await act(async () => undefined);
    expect(props.write).toHaveBeenCalledWith({ op: 'claim', gift: id(1) });
    expect(screen.getByText('Note from Gabriel & Eva')).toBeTruthy();
    expect(screen.getByText(/It’s marked as yours now, so nobody doubles up. Come back here/)).toBeTruthy();
    // The address with Copy, then the shop.
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Copy Delivery address' })));
    expect(props.copy).toHaveBeenCalledWith('12 rue des Lilas\n75011 Paris, France');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Go to lepetitatelier.com' })));
    expect(props.openUrl).toHaveBeenCalledWith('https://lepetitatelier.com/bike');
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

  it('“Cancel, it’s not for me” lets the gift go', async () => {
    const props = sheet({ gift: gift({ case: 1 }), list: list({ ways: [] }) });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Cancel, it’s not for me' })));
    expect(props.write).toHaveBeenCalledWith({ op: 'release', gift: id(1) });
    expect(props.onClose).toHaveBeenCalled();
  });

  it('someone else got there first: says so and closes', async () => {
    const props = sheet({ gift: gift({ case: 1 }), write: vi.fn(async () => ({ ok: false, reason: 'taken' }) as GiftWriteResult) });
    await act(async () => undefined);
    expect(props.refused).toHaveBeenCalledWith('taken');
    expect(props.onClose).toHaveBeenCalled();
  });
});

describe('Chipping in (FR-005, SC-004)', () => {
  it('Buy it or Chip in; switching to Chip in lets the hold go', async () => {
    const props = sheet();
    await act(async () => undefined);
    expect(screen.getByRole('button', { name: 'Buy it', pressed: true })).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Chip in' })));
    expect(props.write).toHaveBeenCalledWith({ op: 'release', gift: id(1) });
    expect(screen.getByText('How much?')).toBeTruthy();
  });

  it('every button and link carries the amount shown, for 25%, 50%, Full and Other in $ and %', async () => {
    const props = sheet({ gift: gift({ case: 3, shop_url: null, shop_name: null }) });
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
    const props = sheet({ gift: gift({ case: 3, shop_url: null, shop_name: null, price_cents: 18000, raised_cents: 4500, chip_in_count: 2 }) });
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
    const props = sheet({ gift: gift({ case: 3, shop_url: null }), openUrl: vi.fn(async () => Promise.reject(new Error('no'))) });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Open Venmo with $32' })));
    expect(props.refused).toHaveBeenCalledWith('open_failed');
    expect(screen.getByRole('button', { name: 'Copy Venmo' })).toBeTruthy();
    expect(screen.getByText('@gabriel-and-eva')).toBeTruthy();
  });
});
