// Spec 117 FR-004: a guest adds, changes and deletes the items of a shared wish list (OC-SharedWishEdit).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { SharedGift, SharedGiftListResponse } from '@cocon/schemas';
import { ToastProvider } from '../../lib/toast';
import { SharedGiftList } from './SharedGiftList';
import { SharedItemForm, type SharedItemFormProps } from './SharedItemForm';
import { expectAccessible } from '../../test/axe';

vi.mock('react-native', async (actual) => ({ ...(await actual<typeof import('react-native')>()), useWindowDimensions: () => ({ width: 390, height: 844, scale: 2, fontScale: 1 }) }));
vi.mock('expo-linking', () => ({ createURL: (p: string) => `ourcocon://${p}` }));
vi.mock('expo-image-picker', () => ({}));
vi.mock('expo-image-manipulator', () => ({ ImageManipulator: {}, SaveFormat: { JPEG: 'jpeg' } }));
vi.mock('expo-crypto', () => ({ randomUUID: () => crypto.randomUUID() }));
vi.mock('expo-clipboard', () => ({ setStringAsync: vi.fn() }));

afterEach(() => cleanup());

const lamp: SharedGift = {
  id: '11111111-1111-4111-8111-111111111111', name: 'Floor lamp', price_cents: 9500, currency: 'USD', shop_url: 'https://nordlys.shop/lamp', shop_name: 'nordlys.shop', photo: null,
  note: 'The black one', most_wanted: false, tags: ['Salon'], case: 1, taken: false, held: false, taken_by: null, mine: null, raised_cents: 0, chip_in_count: 0,
};

function setup(over: Partial<SharedItemFormProps> = {}) {
  const props: SharedItemFormProps = {
    gift: null,
    list: { gifts: [lamp] },
    access: 'edit',
    onEdit: vi.fn<SharedItemFormProps['onEdit']>().mockResolvedValue('ok'),
    copy: vi.fn<SharedItemFormProps['copy']>().mockResolvedValue(true),
    openUrl: vi.fn(),
    onClose: vi.fn(),
    ...over,
  };
  const view = render(<SharedItemForm {...props} />, { wrapper: ToastProvider });
  return { ...props, again: (next: Partial<SharedItemFormProps>) => view.rerender(<SharedItemForm {...props} {...next} />) };
}
const fill = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: string) => act(async () => void fireEvent.click(screen.getByRole('button', { name })));

describe('A guest changes a wish list’s items', () => {
  it('adds one: no photo, nothing filled in from the link', async () => {
    const props = setup();
    expect(screen.queryByText('Photo')).toBeNull();
    expect(screen.queryByText('Most wanted')).toBeNull();
    await click('Save');
    expect(screen.getByText('Give it a name.')).toBeTruthy();
    fill('Name', ' Wool rug ');
    fill('Price', '240');
    fill('Link to the product', 'https://shop.example/rug');
    fill('Note', '2 × 3 m');
    fireEvent.click(screen.getByRole('button', { name: 'Salon' }));
    await expectAccessible();
    await click('Save');
    expect(props.onEdit).toHaveBeenCalledWith({
      op: 'item_add',
      item: { name: 'Wool rug', price_cents: 24000, currency: 'USD', shop_url: 'https://shop.example/rug', note: '2 × 3 m', tags: ['Salon'] },
    });
    expect(props.onClose).toHaveBeenCalled();
  });

  it('too long to send: says what to shorten', async () => {
    const props = setup({ gift: lamp, onEdit: vi.fn<SharedItemFormProps['onEdit']>().mockResolvedValue('too_long') });
    fill('Note', 'é'.repeat(1000));
    await click('Save');
    expect(screen.getByText('This item is too long. Shorten its note or its link.')).toBeTruthy();
    expect(props.onClose).not.toHaveBeenCalled();
  });

  it('changes one, with what it had', async () => {
    const props = setup({ gift: lamp });
    expect((screen.getByLabelText('Price') as HTMLInputElement).value).toBe('95');
    fill('Name', 'Floor lamp, black');
    await click('Save');
    expect(props.onEdit).toHaveBeenCalledWith({
      op: 'item_edit',
      gift: lamp.id,
      item: { name: 'Floor lamp, black', price_cents: 9500, currency: 'USD', shop_url: 'https://nordlys.shop/lamp', note: 'The black one', tags: ['Salon'] },
    });
  });

  it('a link that isn’t one is refused here', async () => {
    const props = setup({ gift: lamp });
    fill('Link to the product', 'not a link');
    await click('Save');
    expect(screen.getByText("That doesn't look like a link.")).toBeTruthy();
    expect(props.onEdit).not.toHaveBeenCalled();
  });

  it('deletes one, and Undo brings it back', async () => {
    const props = setup({ gift: lamp });
    await click('Delete item');
    expect(props.onEdit).toHaveBeenCalledWith({ op: 'item_delete', gift: lamp.id });
    expect(props.onClose).toHaveBeenCalled();
    expect(screen.getByText('Item deleted')).toBeTruthy();
    await click('Undo');
    expect(props.onEdit).toHaveBeenLastCalledWith({ op: 'item_restore', gift: lamp.id });
  });

  it('editing turned off while typing: what was typed stays, to copy', async () => {
    const props = setup();
    fill('Name', 'Wool rug');
    fill('Note', '2 × 3 m');
    props.again({ access: 'look' });
    expect(screen.getByRole('alert').textContent).toBe('You can only look at this list now.');
    expect(screen.getByRole('button', { name: 'Save' }).getAttribute('aria-disabled')).toBe('true');
    await act(async () => void fireEvent.click(screen.getByText('Copy my text')));
    expect(props.copy).toHaveBeenCalledWith('Wool rug\n2 × 3 m');
    props.again({ access: null });
    expect(screen.getByRole('alert').textContent).toBe('This list is no longer shared.');
  });

  it('refusals keep the form open', async () => {
    const props = setup({ onEdit: vi.fn<SharedItemFormProps['onEdit']>().mockResolvedValue('full') });
    fill('Name', 'Wool rug');
    await click('Save');
    expect(screen.getByText('This list is full.')).toBeTruthy();
    expect(props.onClose).not.toHaveBeenCalled();
  });
});

describe('The wish list’s page', () => {
  const list: SharedGiftListResponse = {
    type: 'gift', name: 'Living room', shared_by: ['Gabriel', 'Eva'], can_edit: false, access: 'edit', duration: 'none', expires_at: null, event_date: null, layout: 'list', surprise: true,
    ways: [], delivery: null, closed: false, gift_mode: false, gifts: [lamp],
  };

  it('says You can edit, how many items, and Add an item', async () => {
    const onAdd = vi.fn();
    const onOpen = vi.fn();
    render(<SharedGiftList list={list} use24h today="2026-12-30" onOpen={onOpen} onAdd={onAdd} />, { wrapper: ToastProvider });
    expect(screen.getByText('You can edit')).toBeTruthy();
    expect(screen.getByText('1 item')).toBeTruthy();
    expect(screen.queryByText(/View only/)).toBeNull();
    await click('Add an item');
    expect(onAdd).toHaveBeenCalled();
    cleanup();
    render(<SharedGiftList list={{ ...list, access: 'look' }} use24h today="2026-12-30" onOpen={onOpen} onAdd={onAdd} />, { wrapper: ToastProvider });
    expect(screen.getByText('View only')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add an item' })).toBeNull();
  });
});
