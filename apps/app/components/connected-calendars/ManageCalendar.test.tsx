// Spec 099 FR-008 (design/ui/connected-calendars-ui.md › Manage screen).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ToastProvider } from '../../lib/toast';
import { alex, fakeTracker, gabriel, last, mia, outgoingCalendar } from '../../test/fakes';
import { expectAccessible } from '../../test/axe';
import { ManageCalendar, type ManageCalendarProps } from './ManageCalendar';

vi.mock('expo-linking', () => ({ createURL: (p: string) => `ourcocon://${p}` }));
vi.mock('expo-clipboard', () => ({ setStringAsync: vi.fn() }));

afterEach(cleanup);

const fresh = 'e'.repeat(43);

function setup(over: Partial<ManageCalendarProps> = {}) {
  const props: ManageCalendarProps = {
    calendar: outgoingCalendar(),
    members: [gabriel, alex, mia],
    myMemberId: gabriel.id,
    onUpdate: vi.fn().mockResolvedValue(undefined),
    onReset: vi.fn().mockResolvedValue(fresh),
    onDelete: vi.fn().mockResolvedValue(undefined),
    onBack: vi.fn(),
    copy: vi.fn().mockResolvedValue(true),
    openUrl: vi.fn().mockResolvedValue(true),
    feedBase: 'https://cal.ourcocon.com',
    tracker: fakeTracker(),
    ...over,
  };
  render(<ManageCalendar {...props} />, { wrapper: ToastProvider });
  return props;
}

const press = (role: 'button' | 'switch' | 'checkbox', name: string | RegExp) => act(async () => fireEvent.click(screen.getByRole(role, { name })));

describe('Manage a calendar', () => {
  it('shows the name, the same sections as the create flow, Reset and Delete', async () => {
    setup();
    expect(screen.getByRole('button', { name: 'Edit name: Cocon – Martin' })).toBeTruthy();
    for (const name of ['Whose plans?', 'What to include', 'Add it to your calendar']) expect(screen.getByRole('heading', { name })).toBeTruthy();
    expect(screen.getByText(`https://cal.ourcocon.com/${'c'.repeat(43)}.ics`)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Reset link' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Delete calendar' })).toBeTruthy();
    await expectAccessible();
  });

  it('saves each change at once with "Saved"', async () => {
    const p = setup();
    await press('switch', 'Plan notes');
    expect(p.onUpdate).toHaveBeenLastCalledWith({ include_notes: false });
    expect(p.tracker.track).toHaveBeenLastCalledWith('outgoing_calendar_updated', { field: 'notes' });
    expect(screen.getByText('Saved')).toBeTruthy();

    await press('checkbox', /^Alex/);
    expect(p.onUpdate).toHaveBeenLastCalledWith({ people_member_ids: [gabriel.id, alex.id], include_everyone: true, include_others: false });
    expect(p.tracker.track).toHaveBeenLastCalledWith('outgoing_calendar_updated', { field: 'people' });

    await press('button', 'Edit name: Cocon – Martin');
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Family plans' } });
    await act(async () => fireEvent.blur(screen.getByLabelText('Name')));
    expect(p.onUpdate).toHaveBeenLastCalledWith({ name: 'Family plans' });
    expect(p.tracker.track).toHaveBeenLastCalledWith('outgoing_calendar_updated', { field: 'name' });
    expect(screen.getByRole('button', { name: 'Edit name: Family plans' })).toBeTruthy();
  });

  it("keeps the last tick: nobody ticked isn't saved, and says why", async () => {
    const p = setup();
    await press('checkbox', /^Me/);
    expect(p.onUpdate).toHaveBeenCalledTimes(1);
    await press('checkbox', /^Everyone/);
    expect(p.onUpdate).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Pick at least one person.')).toBeTruthy();
  });

  it('a failed save puts the switch back and says so', async () => {
    setup({ onUpdate: vi.fn().mockRejectedValue(new Error('offline')) });
    await press('switch', 'Plan notes');
    expect(screen.getByText("Couldn't save. Check your connection and try again.")).toBeTruthy();
    expect(screen.getByRole('switch', { name: 'Plan notes' }).getAttribute('aria-checked')).toBe('true');
  });

  it('SC-003: Reset link asks first, then shows the new link', async () => {
    const p = setup();
    await press('button', 'Reset link');
    expect(screen.getByText('Reset link?')).toBeTruthy();
    expect(screen.getByText("The old link will stop working. You'll need to add the calendar again.")).toBeTruthy();
    await press('button', 'Reset');
    expect(p.onReset).toHaveBeenCalledOnce();
    expect(p.tracker.track).toHaveBeenCalledWith('outgoing_calendar_link_reset', {});
    expect(screen.getByText(`https://cal.ourcocon.com/${fresh}.ics`)).toBeTruthy();
  });

  it('Delete calendar asks first, then goes back', async () => {
    const p = setup();
    await press('button', 'Delete calendar');
    expect(screen.getByText('Delete this calendar?')).toBeTruthy();
    expect(screen.getByText('It will stop updating in your other calendar. You can remove it there too.')).toBeTruthy();
    await act(async () => fireEvent.click(last(screen.getAllByRole('button', { name: 'Delete' }))));
    expect(p.onDelete).toHaveBeenCalledOnce();
    expect(p.tracker.track).toHaveBeenCalledWith('outgoing_calendar_deleted', {});
    expect(p.onBack).toHaveBeenCalledOnce();
  });
});
