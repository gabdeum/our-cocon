// Spec 108 on the family's side: Taken and chipped-in on the gift list (FR-002, FR-009), and what
// guests did on Edit gift with "Free this gift" and "Remove this part" (FR-010).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import type { GiftActivity, StoredGift, StoredGiftChipIn, StoredGiftClaim, StoredList } from '@cocon/data';
import { fakeTracker, gabriel, notFollowed } from '../../test/fakes';
import { render } from '../../test/render';
import { expectAccessible } from '../../test/axe';
import { ToastProvider } from '../../lib/toast';
import { GiftGuests, type GiftGuestsProps } from './GiftGuests';
import { GiftList, type GiftListProps } from './GiftList';

vi.mock('expo-image-picker', () => ({}));
vi.mock('expo-image-manipulator', () => ({ ImageManipulator: {}, SaveFormat: { JPEG: 'jpeg' } }));
vi.mock('expo-crypto', () => ({ randomUUID: () => '00000000-0000-4000-8000-000000000999' }));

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
const giftId = (n: number) => `00000000-0000-4000-8000-0000000001${String(n).padStart(2, '0')}`;
const gift = (n: number, over: Partial<StoredGift> = {}): StoredGift => ({
  id: giftId(n),
  list_id: listId,
  name: `Gift ${n}`,
  price_cents: 18000,
  currency: 'USD',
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
const claim = (over: Partial<StoredGiftClaim> = {}): StoredGiftClaim => ({
  id: '00000000-0000-4000-8000-000000000201',
  list_id: listId,
  gift_id: giftId(1),
  status: 'ordered',
  held_until: null,
  guest_name: null,
  guest_contact: null,
  tracking: null,
  message: null,
  revealed: false,
  created_at: '2026-12-16T10:00:00Z',
  ...over,
});
const chipIn = (over: Partial<StoredGiftChipIn> = {}): StoredGiftChipIn => ({
  id: '00000000-0000-4000-8000-000000000301',
  list_id: listId,
  gift_id: giftId(2),
  amount_cents: 4500,
  currency: 'USD',
  way_app: 'venmo',
  guest_name: null,
  guest_contact: null,
  message: null,
  revealed: false,
  created_at: '2026-12-16T10:00:00Z',
  ...over,
});

describe('The gift list with guests (FR-002, FR-009)', () => {
  const setup = (activity: GiftActivity, settings: Record<string, unknown> = {}) => {
    const props: GiftListProps = {
      list: list(settings),
      gifts: [gift(1), gift(2), gift(3)],
      activity,
      photoUrls: {},
      today: '2026-12-24',
      tracker: fakeTracker(),
      online: true,
      onBack: vi.fn(),
      onSettings: vi.fn(),
      onAdd: vi.fn(),
      onEdit: vi.fn(),
      onDelete: vi.fn(),
    };
    render(<GiftList {...props} />, { wrapper: ToastProvider });
  };

  it('Taken, chipped in and “n taken”; Still needed leaves taken gifts out', () => {
    setup({ claims: [claim()], chipIns: [chipIn()] });
    expect(screen.getByText('Sun, Jan 10 · 3 ideas · 1 taken')).toBeTruthy();
    expect(screen.getByText('Taken')).toBeTruthy();
    expect(screen.getByText('$45 of $180')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Still needed' }));
    expect(screen.queryByText('Gift 1')).toBeNull();
    expect(screen.getByText('Gift 2')).toBeTruthy();
  });

  it('who, once the family may see it', () => {
    setup({ claims: [claim({ revealed: true, guest_name: 'Mamie Claire' })], chipIns: [] }, { surprise: false });
    expect(screen.getByText('Taken by Mamie')).toBeTruthy();
  });
});

describe('What guests did, on Edit gift (FR-010)', () => {
  const setup = (over: Partial<GiftGuestsProps> = {}) => {
    const props: GiftGuestsProps = {
      list: list(),
      activity: { claims: [claim()], chipIns: [chipIn()] },
      online: true,
      onFree: vi.fn(async () => undefined),
      onRemove: vi.fn(async () => undefined),
      ...over,
    };
    render(<GiftGuests {...props} />, { wrapper: ToastProvider });
    return props;
  };

  it('SC-003: with Surprise mode on, no name, contact or note shows', async () => {
    setup();
    expect(screen.getByText('A guest is getting it.')).toBeTruthy();
    expect(screen.getByText('You’ll see who after Sun, Jan 10.')).toBeTruthy();
    expect(screen.getByText('$45 · Venmo')).toBeTruthy();
    expect(screen.queryByText(/^From (?!guests)/)).toBeNull();
    await expectAccessible();
  });

  it('shows who, their contact, tracking and note once revealed', () => {
    setup({
      activity: {
        claims: [claim({ revealed: true, guest_name: 'Mamie Claire', guest_contact: 'claire@example.com', tracking: '1Z999', message: 'Happy birthday!' })],
        chipIns: [chipIn({ revealed: true, guest_name: 'Tom' })],
      },
    });
    expect(screen.getByText('From Mamie Claire')).toBeTruthy();
    expect(screen.getByText('claire@example.com')).toBeTruthy();
    expect(screen.getByText('1Z999')).toBeTruthy();
    expect(screen.getByText('Happy birthday!')).toBeTruthy();
    expect(screen.getByText('$45 · Venmo · Tom')).toBeTruthy();
  });

  it('“Free this gift” and “Remove this part” ask first', async () => {
    const props = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Free this gift' }));
    expect(screen.getByText('Free this gift?')).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Free it' })));
    expect(props.onFree).toHaveBeenCalledWith('00000000-0000-4000-8000-000000000201');
    fireEvent.click(screen.getByRole('button', { name: 'Remove the $45 part' }));
    expect(screen.getByText('Remove this part?')).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Remove' })));
    expect(props.onRemove).toHaveBeenCalledWith('00000000-0000-4000-8000-000000000301');
  });
});
