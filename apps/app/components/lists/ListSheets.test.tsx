// Spec 105: New list (FR-007, OC-ListNew) and List settings (FR-008, OC-ListSettings).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import type { StoredList } from '@cocon/data';
import { alex, flush, gabriel, notFollowed } from '../../test/fakes';
import { render } from '../../test/render';
import { expectAccessible } from '../../test/axe';
import { ToastProvider } from '../../lib/toast';
import { ListSettingsSheet } from './ListSettingsSheet';
import { NewListSheet } from './NewListSheet';

afterEach(cleanup);

const list: StoredList = {
  id: '00000000-0000-4000-8000-000000000001',
  type: 'classic',
  name: 'Weekend jobs',
  visibility: 'family',
  body: '',
  settings: {},
  edited_by: gabriel.user_id,
  edited_at: '2026-12-16T10:00:00Z',
  edited_via_link: false,
  ...notFollowed,
  created_by: gabriel.user_id,
  created_at: '2026-12-15T10:00:00Z',
  source: 'app',
};

const noRecipes = { list: [], photoUrls: {} };

describe('New list (spec 105 FR-007)', () => {
  it('only the shipped kinds; Create list stays off until there is a name', async () => {
    const onCreate = vi.fn(async () => undefined);
    render(<NewListSheet online recipes={noRecipes} onCreateRecipes={vi.fn()} onCreate={onCreate} onClose={vi.fn()} />, { wrapper: ToastProvider });
    expect(screen.getByText('Notes')).toBeTruthy();
    expect(screen.getByText('Text, checklists and links')).toBeTruthy();
    // Spec 113 offers wish lists, spec 109 movies and series (NC-13).
    expect(screen.getByText('Wish list')).toBeTruthy();
    expect(screen.getByText('Movies & series')).toBeTruthy();
    expect(screen.getByText('You can change this later in the list’s menu')).toBeTruthy();
    const create = screen.getByRole('button', { name: 'Create list' });
    expect(create.getAttribute('aria-disabled')).toBe('true');

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: '  Birthday ideas ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Only me' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create list' }));
    await flush();
    expect(onCreate).toHaveBeenCalledWith({ type: 'classic', name: 'Birthday ideas', visibility: 'private' }, false);
    await expectAccessible();
  });

  it('spec 113: a wish list asks for Gift list mode, off until switched on', async () => {
    const onCreate = vi.fn(async () => undefined);
    render(<NewListSheet online recipes={noRecipes} onCreateRecipes={vi.fn()} onCreate={onCreate} onClose={vi.fn()} />, { wrapper: ToastProvider });
    expect(screen.queryByRole('switch', { name: 'Gift list mode' })).toBeNull();
    fireEvent.click(screen.getByText('Wish list'));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Living room' } });
    const mode = screen.getByRole('switch', { name: 'Gift list mode' });
    expect(mode.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(mode);
    fireEvent.click(screen.getByRole('button', { name: 'Create list' }));
    await flush();
    expect(onCreate).toHaveBeenCalledWith({ type: 'gift', name: 'Living room', visibility: 'family' }, true);
    await expectAccessible();
  });
});

describe('List settings (spec 105 FR-008)', () => {
  const setup = (over: Partial<Parameters<typeof ListSettingsSheet>[0]> = {}) => {
    const props = { list, me: gabriel.user_id, online: true, onClose: vi.fn(), onEdit: vi.fn(), onChange: vi.fn(async () => undefined), onDelete: vi.fn(), ...over };
    render(<ListSettingsSheet {...props} />, { wrapper: ToastProvider });
    return props;
  };

  it('Edit the list, Name, Who sees it (Only me stops the link), Delete list', async () => {
    const props = setup();
    fireEvent.click(screen.getByText('Edit the list'));
    expect(props.onEdit).toHaveBeenCalledOnce();

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Saturday jobs' } });
    fireEvent.blur(screen.getByLabelText('Name'));
    expect(props.onChange).toHaveBeenCalledWith({ name: 'Saturday jobs' });

    fireEvent.click(screen.getByRole('button', { name: 'Only me' }));
    expect(props.onChange).toHaveBeenLastCalledWith({ visibility: 'private' });
    expect(screen.getByText('Only you see it. Its share link stops working.')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Delete list' }));
    expect(props.onDelete).toHaveBeenCalledOnce();
    await expectAccessible();
  });

  it('someone else’s family list: only its maker can make it Only me', () => {
    setup({ me: alex.user_id });
    expect(screen.getByText('Only the person who made this list can make it Only me.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Only me' }).getAttribute('aria-disabled')).toBe('true');
  });

  it('a failed change says so and puts Who sees it back', async () => {
    setup({ onChange: vi.fn(async () => Promise.reject(new Error('offline'))) });
    fireEvent.click(screen.getByRole('button', { name: 'Only me' }));
    expect(await screen.findByText("Couldn't save. Try again.")).toBeTruthy();
    expect(screen.getByRole('button', { name: 'The family' }).getAttribute('aria-pressed')).toBe('true');
  });
});

describe('Gift list settings (spec 107 FR-007)', () => {
  const gift: StoredList = { ...list, type: 'gift', name: 'Léa’s 7th birthday', settings: { event_date: '2027-01-10', layout: 'boxes', surprise: true, chip_in: true, ways: [] } };
  const setup = (settings: Record<string, unknown> = gift.settings) => {
    const onGift = vi.fn(async () => undefined);
    const onWays = vi.fn();
    render(
      <ListSettingsSheet
        list={{ ...gift, settings }}
        me={gabriel.user_id}
        online
        onClose={vi.fn()}
        onEdit={vi.fn()}
        onChange={vi.fn(async () => undefined)}
        onDelete={vi.fn()}
        gift={{ today: '2026-12-16', weekStartsOn: 1, onChange: onGift, onWays }}
      />,
      { wrapper: ToastProvider },
    );
    return { onGift, onWays };
  };

  it('Date, Show items as; chip in waits for a way; delivery saves when left', async () => {
    const { onGift, onWays } = setup();
    expect(screen.queryByText('Edit the list')).toBeNull();
    expect(screen.getByText('Sunday, Jan 10')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'List' }));
    expect(onGift).toHaveBeenLastCalledWith({ layout: 'list' }, 'layout');
    // Spec 113: Gift list mode took its place.
    expect(screen.queryByRole('switch', { name: 'Surprise mode' })).toBeNull();

    const chip = screen.getByRole('switch', { name: 'Let guests chip in' });
    expect(chip.getAttribute('aria-checked')).toBe('false');
    expect(chip.getAttribute('aria-disabled')).toBe('true');
    expect(screen.getByText('Add a way to chip in first')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add a way to chip in' }));
    expect(onWays).toHaveBeenCalledOnce();

    fireEvent.change(screen.getByLabelText(/Phone for the delivery/), { target: { value: ' 06 12 34 56 78 ' } });
    fireEvent.blur(screen.getByLabelText(/Phone for the delivery/));
    expect(onGift).toHaveBeenLastCalledWith({ delivery: { phone: '06 12 34 56 78' } }, 'delivery_phone');
    await expectAccessible();
  });

  it('spec 113: Gift list mode off leaves only what a plain wish list needs', async () => {
    const { onGift } = setup();
    const mode = screen.getByRole('switch', { name: 'Gift list mode' });
    // A list from before has no value: on.
    expect(mode.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(mode);
    expect(onGift).toHaveBeenLastCalledWith({ gift_mode: false }, 'gift_mode');
    expect(screen.queryByRole('button', { name: /Date/ })).toBeNull();
    for (const name of ['Let guests chip in', 'Close the list']) expect(screen.queryByRole('switch', { name })).toBeNull();
    expect(screen.queryByLabelText(/Delivery address/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Boxes' })).toBeTruthy();
    await expectAccessible();
  });

  it('with a way: the switch works and the row counts the ways', () => {
    const { onGift } = setup({ ...gift.settings, ways: [{ id: '00000000-0000-4000-8000-0000000000aa', app: 'paypal', value: 'gabdem' }] });
    expect(screen.getByRole('button', { name: '1 way to chip in' })).toBeTruthy();
    fireEvent.click(screen.getByRole('switch', { name: 'Let guests chip in' }));
    expect(onGift).toHaveBeenLastCalledWith({ chip_in: false }, 'chip_in');
  });

  it('Close the list: guests only look; turning it off opens it again (2026-12-18)', () => {
    const { onGift } = setup();
    const close = screen.getByRole('switch', { name: 'Close the list' });
    expect(close.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(close);
    expect(onGift).toHaveBeenLastCalledWith({ closed_at: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/) }, 'closed');
    cleanup();
    const reopen = setup({ ...gift.settings, closed_at: '2026-12-18T10:00:00.000Z' });
    fireEvent.click(screen.getByRole('switch', { name: 'Close the list' }));
    expect(reopen.onGift).toHaveBeenLastCalledWith({ closed_at: null }, 'closed');
  });

  it('Date: picked from the month; No date clears it', async () => {
    const { onGift } = setup();
    fireEvent.click(screen.getByRole('button', { name: /Date/ }));
    fireEvent.click(screen.getByRole('button', { name: 'No date' }));
    await flush();
    expect(onGift).toHaveBeenLastCalledWith({ event_date: null }, 'event_date');
  });
});
