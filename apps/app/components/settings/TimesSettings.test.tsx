// Spec 100 FR-005 (design/ui/OC-MenuSettings.md › Times of day): the family's five slots, moved from
// the old Calendar settings with their sheet (spec 029 US6). SC-002: only the owner changes them.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { render } from '../../test/render';
import { DEFAULT_SLOT_TIMES } from '@cocon/calendar';
import { fakeTracker } from '../../test/fakes';
import { TimesSettings, type TimesSettingsProps } from './TimesSettings';
import { expectAccessible } from '../../test/axe';

afterEach(cleanup);

function setup(over: Partial<TimesSettingsProps> = {}) {
  const props: TimesSettingsProps = {
    slotTimes: DEFAULT_SLOT_TIMES,
    use24h: true,
    isOwner: true,
    ownerName: 'Gabriel',
    onSaveSlots: vi.fn().mockResolvedValue(undefined),
    onBack: vi.fn(),
    tracker: fakeTracker(),
    ...over,
  };
  render(<TimesSettings {...props} />);
  return props;
}

const flush = () => act(async () => undefined);

describe('Times of day (OC-MenuSettings)', () => {
  it('reads like the screen: Whole family, the five slots, the hint and the owner note', async () => {
    const { onBack } = setup();
    expect(screen.getByRole('heading', { name: 'Times of day, whole family' })).toBeTruthy();
    expect(screen.getAllByRole('link').map((l) => l.getAttribute('aria-label'))).toEqual([
      'Early morning, 06:00–09:00',
      'Morning, 09:00–12:00',
      'Lunch, 12:00–14:00',
      'Afternoon, 14:00–18:00',
      'Evening, 18:00–22:00',
    ]);
    expect(screen.getByText('Used when anyone picks “Morning” or “Evening” instead of an exact time.')).toBeTruthy();
    expect(screen.getByText('Only Gabriel, the owner, can change these.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Back to Menu' }));
    expect(onBack).toHaveBeenCalledOnce();
    await expectAccessible();
  });

  it('the owner moves Evening to 18:30; Afternoon ends there too', async () => {
    const { onSaveSlots, tracker } = setup();
    fireEvent.click(screen.getByRole('link', { name: 'Evening, 18:00–22:00' }));
    fireEvent.change(screen.getByLabelText('Starts'), { target: { value: '18:30' } });
    expect(screen.getByText('Afternoon will end at 18:30.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await flush();
    expect(onSaveSlots).toHaveBeenCalledWith({ ...DEFAULT_SLOT_TIMES, afternoon: { start: '14:00', end: '18:30' }, evening: { start: '18:30', end: '22:00' } });
    expect(tracker.track).toHaveBeenCalledWith('calendar_settings_changed', { setting: 'times_of_day', value: 'evening' });
  });

  it('refuses times that overlap or don’t read as a time', async () => {
    const { onSaveSlots } = setup();
    fireEvent.click(screen.getByRole('link', { name: 'Evening, 18:00–22:00' }));
    fireEvent.change(screen.getByLabelText('Starts'), { target: { value: '13:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await flush();
    expect(screen.getByText("Times can't overlap. Evening has to start when Afternoon ends.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Starts'), { target: { value: '7pm' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await flush();
    expect(screen.getByText('Use a time like 18:30.')).toBeTruthy();
    expect(onSaveSlots).not.toHaveBeenCalled();
  });

  it('a failed save says so', async () => {
    setup({ onSaveSlots: vi.fn().mockRejectedValue(new Error('offline')) });
    fireEvent.click(screen.getByRole('link', { name: 'Evening, 18:00–22:00' }));
    fireEvent.change(screen.getByLabelText('Starts'), { target: { value: '18:30' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await flush();
    expect(screen.getByText("Couldn't save. Try again.")).toBeTruthy();
  });

  it('SC-002: others see the times without chevrons; offline, nobody can open them', () => {
    setup({ isOwner: false, ownerName: 'Eva' });
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByText('18:00–22:00')).toBeTruthy();
    expect(screen.getByText('Only Eva, the owner, can change these.')).toBeTruthy();
    cleanup();
    setup({ readOnly: true });
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('shows times in 12-hour time when the member picks it', () => {
    setup({ use24h: false });
    expect(screen.getByText('6:00 PM–10:00 PM')).toBeTruthy();
  });
});
