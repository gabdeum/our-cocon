// Spec 039: what the day view shows. User Story 1 (who's busy, All day, the five bands with their
// events or an add row), and the edges the canvas doesn't draw.
import { describe, expect, it } from 'vitest';
import { DEFAULT_SLOT_TIMES } from '@cocon/calendar';
import type { StoredEvent } from '@cocon/data';
import { gabriel, james, mia } from '../test/fakes';
import { memberLook, monthOccurrences } from './calendar-month';
import { isDayEvent, layoutDayView, type DayViewContext } from './calendar-day';
import { layoutDaySheet } from './day-plans';

const eva = { ...mia, id: 'm-eva', display_name: 'Eva', color: 'rose' as const };
const members = [gabriel, eva, james];
const TODAY = '2026-10-25';
const ctx: DayViewContext = { today: TODAY, now: '13:20', look: memberLook(members), slotTimes: DEFAULT_SLOT_TIMES, members };

let n = 0;
function ev(fields: Partial<StoredEvent>): StoredEvent {
  n += 1;
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
    title: 'Event',
    category: null,
    location: null,
    notes: null,
    reminder: null,
    starts_on: TODAY,
    ends_on: TODAY,
    time_type: 'slot',
    slots: ['morning'],
    start_time: null,
    end_time: null,
    recurrence: null,
    members: [gabriel.id],
    responsible_member_id: null,
    visibility: 'family',
    creator_member_id: gabriel.id,
    surprise: null,
    removed_members: [],
    exceptions: [],
    created_by: null,
    updated_by: null,
    source: 'app',
    created_at: '2026-10-01T00:00:00Z',
    updated_at: '2026-10-01T00:00:00Z',
    deleted_at: null,
    ...fields,
  };
}

const layout = (events: StoredEvent[], date = TODAY, viewer = gabriel.id, hidden: ReadonlySet<string> = new Set()) => {
  const day = layoutDayView(date, monthOccurrences(events, '2026-10-01', '2026-11-30', viewer, hidden), ctx);
  return { ...day, allDay: day.allDay.filter(isDayEvent), bands: day.bands.map((b) => ({ ...b, events: b.events.filter(isDayEvent) })) };
};

// OC-CalDay's Sunday.
const sunday = () => [
  ev({ title: 'Brunch at Grandma’s', slots: ['lunch'], location: 'Grandma’s house', members: ['everyone'] }),
  ev({ title: 'Baby swim class', time_type: 'custom', slots: [], start_time: '14:30', end_time: '16:30', location: 'Aquatic Center', members: [james.id], responsible_member_id: gabriel.id }),
  ev({ title: 'Coffee with Sam', time_type: 'custom', slots: [], start_time: '16:00', end_time: '17:00', location: 'Café Lalo' }),
  ev({ title: 'Movie night', slots: ['evening'], location: 'Living room', members: ['everyone'] }),
  ev({ title: 'Poker night', slots: ['evening'], location: 'at Sam’s' }),
];

describe('layoutDayView', () => {
  it('US1: who’s busy with counts, in member order, then Everyone', () => {
    expect(layout(sunday()).busy.map((c) => [c.text, c.initial, c.color])).toEqual([
      ['Gabriel 2', 'G', gabriel.color],
      ['James 1', 'J', 'mint'],
      ['Everyone 2', 'All', 'everyone'],
    ]);
  });

  it('US1: the five bands, each with its events or an add row', () => {
    const { bands, allDay } = layout(sunday());
    expect(allDay).toEqual([]);
    expect(bands.map((b) => [b.title, b.hours, b.events.map((e) => e.title), b.events.length ? null : b.addText])).toEqual([
      ['Early morning', '06:00–09:00', [], '+ Add in the early morning'],
      ['Morning', '09:00–12:00', [], '+ Add in the morning'],
      ['Lunch', '12:00–14:00', ['Brunch at Grandma’s'], null],
      ['Afternoon', '14:00–18:00', ['Baby swim class', 'Coffee with Sam'], null],
      ['Evening', '18:00–22:00', ['Movie night', 'Poker night'], null],
    ]);
    expect(bands[1]?.addLabel).toBe('Add plan in the morning, Sunday October 25');
  });

  it('FR-003: the time line, who takes James, and Now while it’s happening', () => {
    const rows = layout(sunday()).bands.flatMap((b) => b.events);
    expect(rows.map((r) => [r.title, r.time, r.driver, r.nowText, r.initials])).toEqual([
      ['Brunch at Grandma’s', 'Lunch · Grandma’s house', null, 'Now', 'All'],
      ['Baby swim class', '14:30 · Aquatic Center', 'Gabriel takes James', null, 'J'],
      ['Coffee with Sam', '16:00 · Café Lalo', null, null, 'G'],
      ['Movie night', 'Evening · Living room', null, null, 'All'],
      ['Poker night', 'Evening · at Sam’s', null, null, 'G'],
    ]);
    expect(rows[1]?.label).toBe('Baby swim class, James, 14:30 · Aquatic Center, Gabriel takes James');
    expect(rows[0]?.label).toBe('Brunch at Grandma’s, Everyone, Lunch · Grandma’s house, happening now');
  });

  it('FR-003: Now only on today', () => {
    const rows = layout(sunday().map((e) => ({ ...e, starts_on: '2026-10-26', ends_on: '2026-10-26' })), '2026-10-26').bands.flatMap((b) => b.events);
    expect(rows.every((r) => r.nowText === null)).toBe(true);
  });

  it('FR-002: All day rows with "Birthday" and "Day 2 of 3"; they count as busy', () => {
    const day = '2026-10-28';
    const { allDay, busy } = layout(
      [
        ev({ title: 'Eva’s birthday', category: 'birthday', time_type: 'all_day', slots: [], starts_on: day, ends_on: day, members: [eva.id], recurrence: { freq: 'yearly', ends: { type: 'never' } } }),
        ev({ title: 'Lyon trip', time_type: 'all_day', slots: [], starts_on: '2026-10-27', ends_on: '2026-10-29', members: [eva.id] }),
      ],
      day,
    );
    expect(allDay.map((a) => [a.title, a.tag, a.colors])).toEqual([
      ['Eva’s birthday', 'Birthday', ['rose']],
      ['Lyon trip', 'Day 2 of 3', ['rose']],
    ]);
    expect(allDay[1]?.label).toBe('Lyon trip, Eva, all day, Day 2 of 3');
    expect(busy.map((c) => c.text)).toEqual(['Eva 2']);
  });

  it('places custom times in the slot they start in: before 06:00 in Early morning, after 22:00 in Evening', () => {
    const { bands } = layout([
      ev({ title: 'Run', time_type: 'custom', slots: [], start_time: '05:30', end_time: '06:15' }),
      ev({ title: 'Late call', time_type: 'custom', slots: [], start_time: '22:30', end_time: '23:00' }),
      ev({ title: 'Dentist', time_type: 'custom', slots: [], start_time: '10:30', end_time: '11:00' }),
    ]);
    expect(bands.map((b) => b.events.map((e) => e.title))).toEqual([['Run'], ['Dentist'], [], [], ['Late call']]);
  });

  it('an event over several slots sits in its first', () => {
    const { bands } = layout([ev({ title: 'Fair', slots: ['evening', 'afternoon'] })]);
    expect(bands.map((b) => b.events.map((e) => e.time))).toEqual([[], [], [], ['Afternoon'], []]);
  });

  it('Eva’s private event reads Busy for Gabriel, still counts, and shows no driver', () => {
    const { bands, busy } = layout([ev({ title: 'Therapist', time_type: 'custom', slots: [], start_time: '10:00', end_time: '11:00', location: 'Dr. Kay', members: [eva.id, james.id], visibility: 'private', creator_member_id: eva.id, responsible_member_id: eva.id })]);
    expect(bands[1]?.events.map((e) => [e.title, e.time, e.driver])).toEqual([['Busy', '10:00', null]]);
    expect(busy.map((c) => c.text)).toEqual(['Eva 1', 'James 1']);
  });

  it('a surprise hidden from Gabriel shows its cover, with no Birthday tag and no driver', () => {
    const surprise = { visibility: 'surprise' as const, creator_member_id: eva.id, surprise: { hidden_from: [gabriel.id], cover_title: 'Dinner out', cover_note: null } };
    const { allDay, bands } = layout([
      ev({ title: 'Gabriel’s birthday party', category: 'birthday', time_type: 'all_day', slots: [], members: [gabriel.id], recurrence: { freq: 'yearly', ends: { type: 'never' } }, ...surprise }),
      ev({ title: 'Surprise pickup', slots: ['evening'], members: [james.id], responsible_member_id: eva.id, ...surprise }),
    ]);
    expect(allDay.map((a) => [a.title, a.tag])).toEqual([['Dinner out', null]]);
    expect(bands[4]?.events.map((e) => [e.title, e.driver])).toEqual([['Dinner out', null]]);
  });

  it('says who a surprise is hidden from to those in on it (spec 043)', () => {
    const pickup = ev({ title: 'Surprise pickup', slots: ['evening'], location: 'Station', members: [james.id], visibility: 'surprise', creator_member_id: eva.id, surprise: { hidden_from: [gabriel.id], cover_title: 'Dinner out', cover_note: null } });
    expect(layout([pickup], TODAY, eva.id).bands[4]?.events.map((e) => e.time)).toEqual(['Evening · Station · hidden from Gabriel']);
    expect(layout([pickup], TODAY, gabriel.id).bands[4]?.events.map((e) => e.time)).toEqual(['Evening · Station']);
  });

  it('a person hidden in the header’s filter drops out', () => {
    const { busy, bands } = layout(sunday(), TODAY, gabriel.id, new Set([gabriel.id]));
    expect(busy.map((c) => c.text)).toEqual(['James 1', 'Everyone 2']);
    expect(bands[3]?.events.map((e) => e.title)).toEqual(['Baby swim class']);
  });

  it('an empty day: every band shows its add row and nobody is busy', () => {
    const { busy, allDay, bands } = layout([]);
    expect(busy).toEqual([]);
    expect(allDay).toEqual([]);
    expect(bands.map((b) => b.addText)).toEqual(['+ Add in the early morning', '+ Add in the morning', '+ Add in the lunch slot', '+ Add in the afternoon', '+ Add in the evening']);
  });
});

// Spec 037 FR-009: the month's day sheet.
describe('travel in the day view', () => {
  const trip = (title: string, starts_on: string, ends_on: string) => ev({ title, category: 'travel', time_type: 'all_day', slots: [], members: [eva.id], starts_on, ends_on });

  it('the trip ending and the one starting that day share one All day row, split in the middle', () => {
    const { allDay } = layout([trip('Paris', '2026-10-23', '2026-10-25'), trip('Lyon', '2026-10-25', '2026-10-27')]);
    expect(allDay).toHaveLength(1);
    expect(allDay[0]).toMatchObject({ title: 'Paris', tag: 'Day 3 of 3', colors: ['travel'], next: { title: 'Lyon', tag: 'Day 1 of 3', colors: ['travel'] } });
  });

  it('on the other days each trip has its own row', () => {
    const { allDay } = layout([trip('Paris', '2026-10-23', '2026-10-25'), trip('Lyon', '2026-10-25', '2026-10-27')], '2026-10-26');
    expect(allDay).toHaveLength(1);
    expect(allDay[0]).toMatchObject({ title: 'Lyon', tag: 'Day 2 of 3' });
    expect(allDay[0]).not.toHaveProperty('next');
  });
});

describe('layoutDaySheet', () => {
  const sheet = (events: StoredEvent[], date = TODAY, viewer = gabriel.id) =>
    layoutDaySheet(date, monthOccurrences(events, '2026-10-01', '2026-11-30', viewer, new Set()), ctx);

  it('titles the day and counts its events', () => {
    expect(sheet([]).title).toBe('Sunday, October 25');
    expect(sheet([]).addLabel).toBe('Add plan on Sunday, October 25');
    // Spec 070: the panel's button from 600.
    expect(sheet([]).addOn).toBe('+ Add on Sun 25');
    expect([sheet([]).count, sheet([ev({})]).count, sheet([ev({}), ev({})]).count]).toEqual(['Nothing planned', '1 plan', '2 plans']);
  });

  it('shows the day as Home does: trips, birthdays and multi-day plans in the block, the rest by time with who', () => {
    const { multiDay, rows, plans } = sheet([
      ev({ title: 'Coffee', time_type: 'custom', slots: [], start_time: '14:30', end_time: '15:30' }),
      ev({ title: 'Brunch', slots: ['lunch'] }),
      ev({ title: 'Grandma visits', time_type: 'all_day', slots: [], starts_on: '2026-10-24', ends_on: '2026-10-27', members: ['everyone'] }),
      ev({ title: 'Biarritz', category: 'travel', time_type: 'all_day', slots: [], starts_on: '2026-10-24', ends_on: '2026-10-26' }),
      ev({ title: 'Eva’s birthday', category: 'birthday', time_type: 'all_day', slots: [] }),
      ev({ title: 'Pumpkins', time_type: 'all_day', slots: [] }),
      ev({ title: 'Elsewhere', starts_on: '2026-10-26', ends_on: '2026-10-26' }),
    ]);
    expect(multiDay.map((g) => [g.type, g.items.map((i) => i.label)])).toEqual([
      ['trip', ['Biarritz · day 2 of 3 · Gabriel']],
      ['birthday', ['Eva’s birthday']],
      ['other', ['Grandma visits · until Oct 27']],
    ]);
    expect(rows.map((r) => [r.title, r.sub])).toEqual([
      ['Pumpkins', 'All day · Gabriel'],
      ['Brunch', 'Lunch · Gabriel'],
      ['Coffee', '14:30 · Gabriel'],
    ]);
    expect(plans).toBe(6);
  });

  it('Eva’s private event reads Busy for Gabriel', () => {
    const { rows } = sheet([ev({ title: 'Therapist', time_type: 'custom', slots: [], start_time: '10:00', end_time: '11:00', location: 'Dr. Kay', members: [eva.id], visibility: 'private', creator_member_id: eva.id })]);
    expect(rows.map((r) => [r.title, r.sub])).toEqual([['Busy', '10:00 · Eva']]);
  });
});
