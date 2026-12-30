// Spec 046 US2 (one place to control it) and US3 (off in iPhone Settings); spec 100's layout and
// "Pause at night" (design/ui/OC-MenuSettings.md › Notifications).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { render } from '../../test/render';
import { DEFAULT_NOTIFICATION_PREFS } from '@cocon/schemas';
import { fakeTracker } from '../../test/fakes';
import { NotificationSettings, type NotificationSettingsProps } from './NotificationSettings';
import { expectAccessible } from '../../test/axe';

afterEach(cleanup);

function setup(over: Partial<NotificationSettingsProps> = {}) {
  const props: NotificationSettingsProps = {
    supported: true,
    status: 'granted',
    prefs: DEFAULT_NOTIFICATION_PREFS,
    onPref: vi.fn(),
    defaultReminder: 'hour_before',
    onDefaultReminder: vi.fn().mockResolvedValue('saved'),
    managedNames: ['James'],
    quietHours: { from: '22:00', to: '07:00' },
    onQuietHours: vi.fn().mockResolvedValue('saved'),
    quietEnabled: true,
    onQuietEnabled: vi.fn().mockResolvedValue('saved'),
    use24h: true,
    onTurnOn: vi.fn(),
    onOpenSettings: vi.fn(),
    onBack: vi.fn(),
    tracker: fakeTracker(),
    ...over,
  };
  const view = render(<NotificationSettings {...props} />);
  return { ...props, rerender: (next: Partial<NotificationSettingsProps>) => view.rerender(<NotificationSettings {...props} {...next} />) };
}

const flush = () => act(async () => undefined);

describe('Notifications (OC-MenuSettings)', () => {
  it('US2: back to the Menu, the scope tag, then Timers, Plans, To-dos, Lists you follow and Quiet hours, as drawn', async () => {
    const { onBack } = setup();
    expect(screen.getAllByRole('heading').map((h) => h.textContent)).toEqual(['Notifications', 'Timers', 'Plans', 'To-dos', 'Lists you follow', 'Quiet hours']);
    expect(screen.getByRole('heading', { name: 'Notifications, just for you' })).toBeTruthy();
    expect(screen.getByText('On this iPhone. Your phone’s settings can still turn them all off.')).toBeTruthy();
    expect(screen.getAllByRole('switch').map((s) => s.getAttribute('aria-label'))).toEqual([
      'Timer on Lock Screen',
      'Ring when a timer ends',
      'Remind me before plans',
      'When a to-do is due',
      'When something new is added',
      'Pause at night',
    ]);
    expect(screen.getByRole('link', { name: /Quiet hours/ }).textContent).toContain('22:00 – 07:00');
    for (const hint of [
      'Countdown on the Lock Screen and Dynamic Island',
      'Even when the app is closed',
      'For plans that have a reminder',
      'For new plans',
      'Only to-dos given to you. A nudge every hour until it’s done.',
      'At most once a day for each list',
      'To-dos and list news wait until morning. Timers and plan reminders still ring.',
    ])
      expect(screen.getByText(hint)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Plans I’m in' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('link', { name: /Default reminder/ }).textContent).toContain('1 hour before');
    expect(screen.getByText('Plans for James remind the person who takes them, or everyone with the app if nobody’s chosen yet.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Back to Menu' }));
    expect(onBack).toHaveBeenCalledOnce();
    // Spec 030 SC-001.
    await expectAccessible();
  });

  it('US2: every switch and choice saves at once', () => {
    const { onPref } = setup();
    fireEvent.click(screen.getByRole('switch', { name: 'Timer on Lock Screen' }));
    expect(onPref).toHaveBeenLastCalledWith('timers_live', false);
    fireEvent.click(screen.getByRole('switch', { name: 'Ring when a timer ends' }));
    expect(onPref).toHaveBeenLastCalledWith('timers_alert', false);
    fireEvent.click(screen.getByRole('button', { name: 'All family plans' }));
    expect(onPref).toHaveBeenLastCalledWith('reminders_scope', 'all');
    fireEvent.click(screen.getByRole('switch', { name: 'Remind me before plans' }));
    expect(onPref).toHaveBeenLastCalledWith('reminders_on', false);
    fireEvent.click(screen.getByRole('switch', { name: 'When a to-do is due' }));
    expect(onPref).toHaveBeenLastCalledWith('todo_on', false);
    fireEvent.click(screen.getByRole('switch', { name: 'When something new is added' }));
    expect(onPref).toHaveBeenLastCalledWith('lists_on', false);
  });

  it('spec 100 FR-010: "Pause at night" off hides the hours; on shows them again; a failed save says so', async () => {
    const { onQuietEnabled, rerender } = setup();
    fireEvent.click(screen.getByRole('switch', { name: 'Pause at night' }));
    expect(onQuietEnabled).toHaveBeenLastCalledWith(false);
    rerender({ quietEnabled: false });
    expect(screen.getByRole('switch', { name: 'Pause at night' }).getAttribute('aria-checked')).toBe('false');
    expect(screen.queryByRole('link', { name: /Quiet hours/ })).toBeNull();
    rerender({ quietEnabled: true, onQuietEnabled: vi.fn().mockResolvedValue('failed') });
    expect(screen.getByRole('link', { name: /Quiet hours/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('switch', { name: 'Pause at night' }));
    await flush();
    expect(screen.getByText("Couldn't save. Try again.")).toBeTruthy();
  });

  it('spec 059 FR-007: quiet hours, from two times, saved together', async () => {
    const { onQuietHours } = setup({ use24h: false });
    fireEvent.click(screen.getByRole('link', { name: /Quiet hours/ }));
    expect(screen.getByText('No nudges in these hours. What’s due then comes when they end.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '23:30' } });
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '6:00' } });
    expect(screen.getByRole('button', { name: 'Save' }).getAttribute('aria-disabled')).toBe('true');
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '06:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await flush();
    expect(onQuietHours).toHaveBeenCalledWith({ from: '23:30', to: '06:00' });
  });

  it('quiet hours read in this person\'s clock; a failed save says so', async () => {
    setup({ use24h: false, onQuietHours: vi.fn().mockResolvedValue('failed') });
    expect(screen.getByRole('link', { name: /Quiet hours/ }).textContent).toContain('10:00 PM – 7:00 AM');
    fireEvent.click(screen.getByRole('link', { name: /Quiet hours/ }));
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '21:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await flush();
    expect(screen.getByText("Couldn't save. Try again.")).toBeTruthy();
  });

  it('US2: the default for new events, from five choices', async () => {
    const { onDefaultReminder } = setup();
    fireEvent.click(screen.getByRole('link', { name: /Default reminder/ }));
    const choices = screen.getAllByRole('radio');
    expect(choices.map((c) => c.textContent)).toEqual(['None', '15 minutes before', '1 hour before', 'Morning of', '1 day before']);
    expect(screen.getByRole('radio', { name: '1 hour before' }).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(screen.getByRole('radio', { name: '15 minutes before' }));
    await flush();
    expect(onDefaultReminder).toHaveBeenCalledWith('minutes_15');
  });

  it('a failed save says so', async () => {
    setup({ onDefaultReminder: vi.fn().mockResolvedValue('failed') });
    fireEvent.click(screen.getByRole('link', { name: /Default reminder/ }));
    fireEvent.click(screen.getByRole('radio', { name: 'None' }));
    await flush();
    expect(screen.getByText("Couldn't save. Try again.")).toBeTruthy();
  });

  it('reminders off: the two rows below the switch are hidden', () => {
    setup({ prefs: { ...DEFAULT_NOTIFICATION_PREFS, reminders_on: false } });
    expect(screen.queryByText('Remind me about')).toBeNull();
    expect(screen.queryByText('Default reminder')).toBeNull();
  });

  it('no members without the app: no hint under Plans', () => {
    setup({ managedNames: [] });
    expect(screen.queryByText(/remind the person who takes/)).toBeNull();
  });

  it('US3: off in iPhone Settings, the warning and a way there, everything else dimmed', () => {
    const { onOpenSettings, onPref } = setup({ status: 'denied' });
    expect(screen.getByRole('status').textContent).toBe(
      'Notifications are off for Our CoconTimers can’t chime, and to-dos and plan reminders won’t arrive while the app is closed.Open iPhone Settings',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Open iPhone Settings' }));
    expect(onOpenSettings).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('switch', { name: 'Timer on Lock Screen' }));
    expect(onPref).not.toHaveBeenCalled();
  });

  it('not asked yet: "Turn on notifications" at the top', () => {
    const { onTurnOn, tracker } = setup({ status: 'undetermined' });
    expect(tracker.track).toHaveBeenCalledWith('notifications_ask_shown', { trigger: 'settings' });
    fireEvent.click(screen.getByRole('button', { name: 'Turn on notifications' }));
    expect(onTurnOn).toHaveBeenCalledOnce();
  });

  it('web: only "Notifications work in the iPhone app."', () => {
    setup({ supported: false, status: null });
    expect(screen.getByText('Notifications work in the iPhone app.')).toBeTruthy();
    expect(screen.queryAllByRole('switch')).toHaveLength(0);
    expect(screen.getAllByRole('heading').map((h) => h.textContent)).toEqual(['Notifications']);
  });
});
