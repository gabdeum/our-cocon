// Spec 105 on a classic list (OC-ListClassic, OC-ListClassicEdit): the page (FR-010), ticking
// (SC-004's tick saves at once), a long press opens the editor and a tap never does (SC-005), the
// bottom bar's two cases and the hint (FR-013), and the editor's ✓ with the overwrite toast (FR-012).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { StoredList } from '@cocon/data';
import { alex, fakeTracker, flush, gabriel, notFollowed } from '../../test/fakes';
import { render } from '../../test/render';
import { expectAccessible } from '../../test/axe';
import { ToastProvider } from '../../lib/toast';
import { ClassicList, type ClassicListProps } from './ClassicList';

afterEach(cleanup);

const now = Date.parse('2026-12-16T12:00:00Z');
const one = '# Jobs\n\n- [x] Clear the gutters\n- [ ] Fix the tap\n- [ ] Pump the tyres';
const several = '- [ ] Passports\n\nThen:\n\n- [ ] Close the shutters';
const list = (body: string): StoredList => ({
  id: '00000000-0000-4000-8000-000000000001',
  type: 'classic',
  name: 'Weekend jobs',
  visibility: 'family',
  body,
  settings: {},
  edited_by: alex.user_id,
  edited_at: new Date(now - 2 * 3_600_000).toISOString(),
  edited_via_link: false,
  ...notFollowed,
  created_by: gabriel.user_id,
  created_at: new Date(now - 86_400_000).toISOString(),
  source: 'app',
});

function setup(over: Partial<ClassicListProps> = {}) {
  const tracker = fakeTracker();
  const props: ClassicListProps = {
    list: list(one),
    members: [gabriel, alex],
    me: gabriel.user_id,
    tracker,
    online: true,
    hintDone: false,
    onBack: vi.fn(),
    onSettings: vi.fn(),
    checklist: { save: vi.fn(async () => 'saved' as const), reload: vi.fn(async () => null) },
    onAppend: vi.fn(async () => true),
    onSave: vi.fn(async () => null),
    onEdited: vi.fn(),
    now,
    ...over,
  };
  const view = render(<ClassicList {...props} />, { wrapper: ToastProvider });
  return { props, tracker, rerender: (next: Partial<ClassicListProps>) => view.rerender(<ClassicList {...props} {...next} />) };
}

const body = () => screen.getByTestId('list-body');
const longPress = async (el: Element) => {
  vi.useFakeTimers();
  fireEvent.pointerDown(el);
  fireEvent.mouseDown(el);
  await act(async () => void vi.advanceTimersByTime(800));
  fireEvent.pointerUp(el);
  fireEvent.mouseUp(el);
  vi.useRealTimers();
};

describe('Classic list (spec 105)', () => {
  it('FR-010: title, who edited it, progress, the note; Settings in the top bar (Share only when given, spec 106)', async () => {
    setup();
    expect(screen.getByRole('heading', { name: 'Weekend jobs', level: 1 })).toBeTruthy();
    expect(screen.getByText('Edited by Alex · 2 h ago')).toBeTruthy();
    expect(screen.getByText('1 of 3 done')).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: 'Fix the tap' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'List settings' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Share/ })).toBeNull();
    await expectAccessible();
  });

  it('spec 117 FR-005: a guest\'s changes say when, with Undo; it asks first once the family changed them too', async () => {
    const undo = vi.fn(async (force: boolean) => (force ? ('done' as const) : ('changed' as const)));
    const guestEdit = { id: 'e', editedAt: new Date(now - 2 * 60_000).toISOString(), undo };
    const { rerender } = setup({ list: { ...list(one), edited_by: null, edited_via_link: true }, guestEdit });
    // Once, not beside the list's own line.
    expect(screen.getAllByText(/via the shared link/)).toHaveLength(1);
    expect(screen.getByText('Changed via the shared link · 2 min ago')).toBeTruthy();
    await act(async () => void fireEvent.click(screen.getByText('Undo')));
    expect(undo).toHaveBeenCalledWith(false);
    const dialog = screen.getByRole('alertdialog');
    expect(dialog.textContent).toContain('Those changes will be lost too.');
    await act(async () => void fireEvent.click(within(dialog).getByRole('button', { name: 'Undo' })));
    expect(undo).toHaveBeenLastCalledWith(true);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    rerender({ list: list(one), guestEdit });
    expect(screen.getByText('Edited by Alex · 2 h ago')).toBeTruthy();
    expect(screen.getByText('Changed via the shared link · 2 min ago')).toBeTruthy();
  });

  it('spec 106: Share in the top bar of a family list; "Changed via the shared link" after a guest', () => {
    const onShare = vi.fn();
    setup({ onShare, list: { ...list(one), edited_by: null, edited_via_link: true } });
    fireEvent.click(screen.getByRole('button', { name: 'Share Weekend jobs' }));
    expect(onShare).toHaveBeenCalled();
    expect(screen.getByText('Changed via the shared link · 2 h ago')).toBeTruthy();
  });

  it('FR-010: ticking saves at once, over the body it was made on', async () => {
    const { props } = setup();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Fix the tap' }));
    await flush();
    expect(props.checklist.save).toHaveBeenCalledWith(one, one.replace('- [ ] Fix the tap', '- [x] Fix the tap'));
    // Ticking never opens the editor (SC-005).
    expect(screen.queryByLabelText('List name')).toBeNull();
  });

  it('SC-005: a tap on the text does nothing; a long press opens the editor', async () => {
    const { tracker, props } = setup();
    fireEvent.click(body());
    expect(screen.queryByLabelText('List name')).toBeNull();
    await longPress(body());
    expect((screen.getByLabelText('List name') as HTMLInputElement).value).toBe('Weekend jobs');

    fireEvent.change(screen.getByLabelText('List'), { target: { value: `${one}\n- [ ] Oil the gate` } });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await flush();
    expect(props.onSave).toHaveBeenCalledWith('Weekend jobs', `${one}\n- [ ] Oil the gate`, list(one).edited_at);
    expect(tracker.track).toHaveBeenCalledWith('list_edited', { from: 'long_press', checklists: '1' });
    expect(props.onEdited).toHaveBeenCalledOnce();
    expect(screen.queryByLabelText('List name')).toBeNull();
  });

  it('SC-005: a long press on a checklist item opens the editor too, without ticking it', async () => {
    const { props } = setup();
    await longPress(screen.getByRole('checkbox', { name: 'Fix the tap' }));
    expect(screen.getByLabelText('List name')).toBeTruthy();
    expect(props.checklist.save).not.toHaveBeenCalled();
  });

  it('FR-013: one checklist: "Add to the checklist" adds an item to it, with the hint until the first edit', async () => {
    const { props, tracker, rerender } = setup();
    expect(screen.getByText('Press and hold the text to edit it')).toBeTruthy();
    fireEvent.change(screen.getByRole('textbox', { name: 'Add to the checklist' }), { target: { value: 'Oil the gate' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add to the checklist' }));
    await flush();
    expect(props.onAppend).toHaveBeenCalledWith(one, `${one}\n- [ ] Oil the gate`);
    expect(tracker.track).toHaveBeenCalledWith('list_item_added', { type: 'classic' });
    rerender({ hintDone: true });
    expect(screen.queryByText('Press and hold the text to edit it')).toBeNull();
  });

  it('FR-013: several checklists or none: "Edit the text" opens the editor, no hint', async () => {
    const { tracker } = setup({ list: list(several) });
    expect(screen.queryByRole('textbox', { name: 'Add to the checklist' })).toBeNull();
    expect(screen.queryByText('Press and hold the text to edit it')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Edit the text' }));
    expect(screen.getByLabelText('List name')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('List name'), { target: { value: 'Before we leave' } });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(tracker.track).toHaveBeenCalledWith('list_edited', { from: 'edit_bar', checklists: 'many' }));
  });

  it('FR-012: back with changes asks first; a save over someone else’s edit says so', async () => {
    const { props } = setup({ list: list(''), onSave: vi.fn(async () => alex.user_id) });
    expect(screen.getByText('Nothing here yet.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Edit the text' }));
    fireEvent.change(screen.getByLabelText('List'), { target: { value: 'Call the plumber' } });
    fireEvent.click(screen.getByRole('button', { name: 'Back to Lists' }));
    expect(screen.getByRole('alertdialog', { name: 'Discard your changes?' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await flush();
    expect(props.onSave).toHaveBeenCalled();
    expect(await screen.findByText('Alex changed this list while you were editing. Your version is saved.')).toBeTruthy();
  });

  it('a failed save keeps the editor open with the text', async () => {
    setup({ onSave: vi.fn(async () => Promise.reject(new Error('offline'))) });
    await longPress(body());
    fireEvent.change(screen.getByLabelText('List'), { target: { value: 'Changed' } });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(await screen.findByText("Couldn't save. Try again.")).toBeTruthy();
    expect((screen.getByLabelText('List') as HTMLInputElement).value).toBe('Changed');
  });

  it('a list that has gone says so', () => {
    setup({ list: null });
    expect(screen.getByText('This list isn’t here any more.')).toBeTruthy();
  });
});
