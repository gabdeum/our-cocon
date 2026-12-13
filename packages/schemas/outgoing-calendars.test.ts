import { describe, expect, it } from 'vitest';
import { defaultOutgoingCalendar, OutgoingCalendarSettings, OutgoingCalendarUpdate } from './outgoing-calendars';

const ME = '3f0c1d6e-2b1a-4c8e-9a52-0d7e1f4b6a01';

describe('outgoing calendar settings (spec 097)', () => {
  it('defaults to me + Everyone, both sources, private on, surprises off, notes on (FR-007)', () => {
    expect(defaultOutgoingCalendar(ME, 'Family plans')).toEqual({
      name: 'Family plans',
      people_member_ids: [ME],
      include_everyone: true,
      include_others: false,
      include_sources: ['app', 'assistant'],
      include_own_private: true,
      include_secret: false,
      include_notes: true,
    });
  });

  it('needs a name of 1 to 60 characters, trimmed', () => {
    const base = defaultOutgoingCalendar(ME, 'x');
    expect(OutgoingCalendarSettings.parse({ ...base, name: '  Plans  ' }).name).toBe('Plans');
    expect(OutgoingCalendarSettings.safeParse({ ...base, name: '   ' }).error?.issues[0]?.message).toBe('name_required');
    expect(OutgoingCalendarSettings.safeParse({ ...base, name: 'x'.repeat(61) }).error?.issues[0]?.message).toBe('name_too_long');
  });

  it('needs at least one person and one source', () => {
    const base = defaultOutgoingCalendar(ME, 'x');
    const none = { ...base, people_member_ids: [], include_everyone: false, include_others: false };
    expect(OutgoingCalendarSettings.safeParse(none).error?.issues[0]?.message).toBe('people_required');
    expect(OutgoingCalendarSettings.safeParse({ ...none, include_others: true }).success).toBe(true);
    expect(OutgoingCalendarSettings.safeParse({ ...base, include_sources: [] }).success).toBe(false);
  });

  it('never lets a change set the token or the owner', () => {
    expect(OutgoingCalendarUpdate.safeParse({ token: 'x'.repeat(43) }).success).toBe(false);
    expect(OutgoingCalendarUpdate.safeParse({ owner_member_id: ME }).success).toBe(false);
  });
});
