// Spec 100 FR-007 and FR-008 (design/ui/OC-MenuSettings.md › Language & display): language, units,
// the time zone this member's times follow, the clock and the calendar, all just for them. SC-003.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { render } from '../../test/render';
import { DEFAULT_MEMBER_CALENDAR_SETTINGS } from '@cocon/schemas';
import { calendarPrefs } from '../../lib/calendar-prefs';
import { fakeTracker } from '../../test/fakes';
import { DisplaySettings, type DisplaySettingsProps } from './DisplaySettings';
import { expectAccessible } from '../../test/axe';

afterEach(cleanup);

function setup(over: Partial<DisplaySettingsProps> = {}) {
  const props: DisplaySettingsProps = {
    languageName: 'English',
    onOpenLanguage: vi.fn(),
    units: 'metric',
    onUnitsChange: vi.fn().mockResolvedValue('saved'),
    prefs: calendarPrefs(DEFAULT_MEMBER_CALENDAR_SETTINGS, 'FR', true),
    onChange: vi.fn().mockResolvedValue('saved'),
    familyTimeZone: 'America/New_York',
    myTimeZone: null,
    phoneTimeZone: 'Europe/Paris',
    isOwner: true,
    onUsePhoneZone: vi.fn().mockResolvedValue(undefined),
    onUseFamilyZone: vi.fn().mockResolvedValue(undefined),
    onBack: vi.fn(),
    tracker: fakeTracker(),
    ...over,
  };
  render(<DisplaySettings {...props} />);
  return props;
}

const flush = () => act(async () => undefined);
const zoneRow = () => screen.queryByRole('link', { name: /Time zone/ });
const openZone = () => fireEvent.click(screen.getByRole('link', { name: /Time zone/ }));

describe('Language & display (OC-MenuSettings)', () => {
  it('reads like the screen: Just for you, then Language & units, Time and Calendar', async () => {
    const { onBack, onOpenLanguage } = setup();
    expect(screen.getByRole('heading', { name: 'Language & display, just for you' })).toBeTruthy();
    expect(screen.getAllByRole('heading').map((h) => h.textContent)).toEqual(['Language & display', 'Language & units', 'Time', 'Calendar']);
    expect(screen.getByText('How Our Cocon looks and reads for you.')).toBeTruthy();
    for (const hint of ['For menus and buttons', 'A recipe’s ⋯ can switch them for one visit', 'Your plans and to-dos show in this time', 'Automatic follows this phone', 'Also on Home, 3 days ahead', 'So today and what’s next stand out'])
      expect(screen.getByText(hint)).toBeTruthy();
    expect(zoneRow()?.textContent).toContain('New York');
    fireEvent.click(screen.getByRole('link', { name: /Language/ }));
    expect(onOpenLanguage).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Back to Menu' }));
    expect(onBack).toHaveBeenCalledOnce();
    await expectAccessible();
  });

  it('units, time format, week start, Opens on and the switches save for this member', async () => {
    const { onUnitsChange, onChange } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Imperial · oz, °F' }));
    await flush();
    expect(onUnitsChange).toHaveBeenCalledWith('imperial');
    fireEvent.click(screen.getByRole('button', { name: '12-hour' }));
    await flush();
    expect(onChange).toHaveBeenLastCalledWith({ time_format: '12h' });
    fireEvent.click(screen.getByRole('button', { name: 'Monday' }));
    await flush();
    expect(onChange).toHaveBeenLastCalledWith({ week_start: 'monday' });
    fireEvent.click(within(screen.getByRole('group', { name: 'Opens on' })).getByRole('button', { name: 'Agenda' }));
    await flush();
    expect(onChange).toHaveBeenLastCalledWith({ opens_on: 'agenda' });
    fireEvent.click(screen.getByRole('switch', { name: /Show birthdays/ }));
    await flush();
    expect(onChange).toHaveBeenLastCalledWith({ show_birthdays: false });
  });

  it('a failed save says so', async () => {
    setup({ onChange: vi.fn().mockResolvedValue('failed') });
    fireEvent.click(screen.getByRole('switch', { name: /Fade past days/ }));
    await flush();
    expect(screen.getByText("Couldn't save. Try again.")).toBeTruthy();
  });

  it('SC-003: on the family’s time, "This phone’s time zone" keeps my times here, for me only', async () => {
    const { onUsePhoneZone, tracker } = setup();
    openZone();
    expect(screen.getByText('Your plans and to-dos show in this time. The rest of the family keeps theirs.')).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'The family’s time zone (New York)' }).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(screen.getByRole('radio', { name: 'This phone’s time zone (Paris)' }));
    await flush();
    expect(onUsePhoneZone).toHaveBeenCalledOnce();
    expect(tracker.track).toHaveBeenCalledWith('time_zone_set', { choice: 'phone' });
  });

  it('SC-003: on my own zone, "The family’s time zone" goes back to it', async () => {
    const { onUseFamilyZone, tracker } = setup({ myTimeZone: 'Europe/Paris' });
    expect(zoneRow()?.textContent).toContain('Paris');
    openZone();
    expect(screen.getByRole('radio', { name: 'This phone’s time zone (Paris)' }).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(screen.getByRole('radio', { name: 'The family’s time zone (New York)' }));
    await flush();
    expect(onUseFamilyZone).toHaveBeenCalledOnce();
    expect(tracker.track).toHaveBeenCalledWith('time_zone_set', { choice: 'family' });
  });

  it('the family’s zone is this phone’s: only one option, ticked, and picking it saves nothing', async () => {
    const { onUsePhoneZone, tracker } = setup({ familyTimeZone: 'Europe/Paris' });
    openZone();
    expect(screen.getAllByRole('radio').map((r) => r.textContent)).toEqual(['This phone’s time zone (Paris)']);
    fireEvent.click(screen.getByRole('radio', { name: 'This phone’s time zone (Paris)' }));
    await flush();
    expect(onUsePhoneZone).not.toHaveBeenCalled();
    expect(tracker.track).not.toHaveBeenCalledWith('time_zone_set', expect.anything());
  });

  it('no family zone yet: the owner picks this phone’s; others see it read-only', async () => {
    const { onUsePhoneZone } = setup({ familyTimeZone: null });
    openZone();
    fireEvent.click(screen.getByRole('radio', { name: 'This phone’s time zone (Paris)' }));
    await flush();
    // The route sets the family's zone (spec 029 FR-010).
    expect(onUsePhoneZone).toHaveBeenCalledOnce();
    cleanup();
    setup({ familyTimeZone: null, isOwner: false });
    expect(zoneRow()).toBeNull();
    expect(screen.getByText('Paris')).toBeTruthy();
  });

  it('a failed time zone save says so and keeps the sheet open', async () => {
    setup({ onUsePhoneZone: vi.fn().mockRejectedValue(new Error('offline')) });
    openZone();
    fireEvent.click(screen.getByRole('radio', { name: 'This phone’s time zone (Paris)' }));
    await flush();
    expect(screen.getByText("Couldn't save. Try again.")).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'This phone’s time zone (Paris)' })).toBeTruthy();
  });

  it('offline: everything readable, nothing changes', () => {
    setup({ readOnly: true });
    expect(zoneRow()).toBeNull();
    expect(screen.getByRole('group', { name: 'Opens on' }).getAttribute('aria-disabled')).toBe('true');
  });
});
