// Spec 083 FR-008–FR-011 (design/screens/OC-AdminCheckins.dc.html): the app admin's override.
// Every change saves at once; Send now, Preview and Reset (confirmed first) with their events.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { DEFAULT_OVERRIDE, type CheckinOverride } from '@cocon/data';
import { render } from '../../test/render';
import { fakeTracker } from '../../test/fakes';
import { expectAccessible } from '../../test/axe';
import { AdminCheckins, type AdminCheckinsProps } from './AdminCheckins';

afterEach(cleanup);

function setup(over: Partial<AdminCheckinsProps> = {}) {
  const props: AdminCheckinsProps = {
    override: DEFAULT_OVERRIDE,
    onChange: vi.fn().mockResolvedValue(true),
    onSendNow: vi.fn().mockResolvedValue('sent'),
    onReset: vi.fn().mockResolvedValue(true),
    onPreview: vi.fn(),
    language: 'en',
    tracker: fakeTracker(),
    onBack: vi.fn(),
    ...over,
  };
  render(<AdminCheckins {...props} />);
  return props;
}

const flush = () => act(async () => undefined);
const saved = (p: AdminCheckinsProps): CheckinOverride => (p.onChange as ReturnType<typeof vi.fn>).mock.lastCall?.[0];

describe('Family check-ins (OC-AdminCheckins)', () => {
  it('says what the design says, in its order', async () => {
    setup({ override: { ...DEFAULT_OVERRIDE, forced_sets: ['cooking_mode.heavy', 'calendar.never_used'] } });
    expect(screen.getAllByRole('heading').map((h) => h.textContent)).toEqual(['Family check-ins', 'Ask these next', 'Send by']);
    for (const text of [
      'Admin · only you see this',
      'Pause check-ins',
      'Nothing is sent to our family',
      'Ask answered questions again',
      'For testing the same forms twice',
      'How often',
      'Default is every 14 days',
      '14 days',
      'Cooking mode · used a lot',
      'Calendar · never used',
      '+ Add questions',
      'Empty means the usual pick from what your family used most.',
      'Reminder',
      'Push',
      'Email',
      'Our family’s answers stay out of the results.',
      'Send a check-in now',
      'Preview a form',
      'Reset our check-in history',
    ])
      expect(screen.getByText(text), text).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Remove Cooking mode, used a lot' })).toBeTruthy();
    await expectAccessible(document.body);
  });

  it('FR-007: each change saves the whole override at once', async () => {
    const p = setup();
    fireEvent.click(screen.getByRole('switch', { name: /Pause check-ins/ }));
    await flush();
    expect(saved(p)).toEqual({ ...DEFAULT_OVERRIDE, paused: true });
    fireEvent.click(screen.getByRole('button', { name: 'More days' }));
    await flush();
    expect(saved(p).cadence_days).toBe(15);
    expect(screen.getByText('15 days')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Email' }));
    await flush();
    expect(saved(p).channels).toEqual({ reminder: true, push: true, email: false });
  });

  it('FR-008: + Add questions lists every module scenario; picking adds it in order, × takes it out', async () => {
    const p = setup();
    fireEvent.click(screen.getByRole('button', { name: '+ Add questions' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Calendar · never used' }));
    await flush();
    expect(saved(p).forced_sets).toEqual(['calendar.never_used']);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Groceries · used a little' }));
    await flush();
    expect(saved(p).forced_sets).toEqual(['calendar.never_used', 'groceries.light']);
    fireEvent.click(screen.getByRole('button', { name: 'Remove Calendar, never used' }));
    await flush();
    expect(saved(p).forced_sets).toEqual(['groceries.light']);
  });

  it('a change that can\'t be saved goes back and says so', async () => {
    setup({ onChange: vi.fn().mockResolvedValue(false) });
    fireEvent.click(screen.getByRole('switch', { name: /Pause check-ins/ }));
    await flush();
    expect(screen.getByRole('switch', { name: /Pause check-ins/ }).getAttribute('aria-checked')).toBe('false');
    expect(screen.getByText('Couldn’t do that. Check your connection and try again.')).toBeTruthy();
  });

  it('FR-009, SC-003: Send now, with its event and toast; not a founder says how', async () => {
    const p = setup({ override: { ...DEFAULT_OVERRIDE, forced_sets: ['recipes.light'] } });
    fireEvent.click(screen.getByRole('button', { name: 'Send a check-in now' }));
    await flush();
    expect(p.onSendNow).toHaveBeenCalledOnce();
    expect(p.tracker.track).toHaveBeenCalledWith('admin_checkin_sent_now', { forced_sets: ['recipes.light'] });
    expect(screen.getByText('Check-in on its way. It’ll be in your reminders within a minute.')).toBeTruthy();
    cleanup();
    setup({ onSendNow: vi.fn().mockResolvedValue('not_founder') });
    fireEvent.click(screen.getByRole('button', { name: 'Send a check-in now' }));
    await flush();
    expect(screen.getByText('Your family isn’t in the Founders’ circle yet. Join it in Menu › Family.')).toBeTruthy();
  });

  it('FR-010: Preview a form opens the chosen set', () => {
    const p = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Preview a form' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Cooking mode · used a lot' }));
    expect(p.onPreview).toHaveBeenCalledWith('cooking_mode.heavy');
  });

  it('FR-011: Reset asks first, with the spec\'s words', async () => {
    const p = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Reset our check-in history' }));
    expect(screen.getByText('Reset our check-ins?')).toBeTruthy();
    expect(screen.getByText('This deletes your family’s check-in answers and history. Real families aren’t affected.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(p.onReset).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Reset our check-in history' }));
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    await flush();
    expect(p.onReset).toHaveBeenCalledOnce();
    expect(p.tracker.track).toHaveBeenCalledWith('admin_checkin_reset', {});
    expect(screen.getByText('Check-in history reset.')).toBeTruthy();
  });
});
