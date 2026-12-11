// Spec 096 (Home v2): the greeting (028 FR-007), Today's plans (FR-005–FR-007), the Plans count
// (FR-004), the day sentence (FR-003, SC-001), the recipe card's state (FR-010–FR-013) and the
// cooking card's timer.
import { describe, expect, it } from 'vitest';
import { DEFAULT_SLOT_TIMES } from '@cocon/calendar';
import type { StoredEvent } from '@cocon/data';
import { gabriel, james, mia, storedEvent } from '../test/fakes';
import { memberLook } from './calendar-month';
import { cardWindow, cookTimerFor, daySentence, firstName, greeting, homeDate, homeRecipeState, layoutTodaysPlans, plansCount, type PlansContext } from './home';
import type { Timer } from './timers';

const eva = { ...mia, id: 'm-eva', display_name: 'Eva', color: 'rose' as const };
const members = [gabriel, eva, james];
/** A Sunday. */
const TODAY = '2026-10-25';
const ctx: PlansContext = { today: TODAY, now: '12:30', look: memberLook(members), slotTimes: DEFAULT_SLOT_TIMES, members, me: gabriel };

const ev = (fields: Partial<StoredEvent>) => storedEvent({ starts_on: TODAY, ends_on: TODAY, ...fields });
const at = (title: string, start: string, end: string, more: Partial<StoredEvent> = {}) => ev({ title, time_type: 'custom', slots: [], start_time: start, end_time: end, ...more });
const allDay = { time_type: 'all_day' as const, slots: [] };
const birthday = (title: string, date: string, member = eva.id) =>
  ev({ title, category: 'birthday', starts_on: date, ends_on: date, ...allDay, recurrence: { freq: 'yearly', ends: { type: 'never' } }, members: [member] });
const trip = (title: string, from: string, to: string, more: Partial<StoredEvent> = {}) => ev({ title, category: 'travel', starts_on: from, ends_on: to, ...allDay, ...more });

describe('greeting (spec 028 FR-007, kept by 096)', () => {
  it.each([
    ['04:59', 'Good evening Gabriel'],
    ['05:00', 'Good morning Gabriel'],
    ['12:00', 'Hi Gabriel'],
    ['18:00', 'Good evening Gabriel'],
  ])('at %s says "%s"', (now, text) => expect(greeting(now, 'Gabriel')).toBe(text));

  it('uses the first name and the long date', () => {
    expect(firstName('Gabriel Demange')).toBe('Gabriel');
    expect(homeDate(TODAY)).toBe('Sunday, Oct 25');
  });

  it('loads two weeks, for "Next up"', () => expect(cardWindow(TODAY)).toEqual({ from: TODAY, to: '2026-11-07' }));
});

describe('layoutTodaysPlans (FR-005–FR-007)', () => {
  it('FR-006: everyone’s plans today by start, "{time or slot} · {who}", the driver first, "Now" on the current one', () => {
    const plans = layoutTodaysPlans(
      [
        at('Dinner by the port', '20:00', '22:00', { members: ['everyone'] }),
        at('Baby swim class', '12:15', '13:00', { members: [james.id], responsible_member_id: gabriel.id }),
        at('Surf lesson', '16:00', '17:30', { members: [gabriel.id] }),
      ],
      ctx,
    );
    expect(plans.rows.map((r) => [r.title, r.sub, r.tag?.label ?? null])).toEqual([
      ['Baby swim class', '12:15 · Gabriel takes James', 'Now'],
      ['Surf lesson', '16:00 · Gabriel', null],
      ['Dinner by the port', '20:00 · Everyone', null],
    ]);
    expect(plansCount(plans)).toBe(3);
  });

  it('SC-002 (FR-005, busy variant): two trips, a birthday and school holidays make 3 lines with 4 items, trips first; none counts as a plan', () => {
    const plans = layoutTodaysPlans(
      [
        trip('Biarritz trip', '2026-10-24', '2026-10-26', { members: ['everyone'] }),
        trip('Eva in Lyon', TODAY, '2026-10-26', { members: [eva.id], location: 'Lyon' }),
        birthday('Grandma’s birthday', TODAY, james.id),
        ev({ title: 'School holidays', starts_on: '2026-10-20', ends_on: '2026-11-03', ...allDay, members: [james.id] }),
        at('Lunch by the beach', '13:00', '14:00', { members: ['everyone'] }),
      ],
      ctx,
    );
    const lines = plans.multiDay.filter((g) => g.items.length > 0);
    expect(lines.map((g) => [g.type, g.items.map((i) => i.name + i.detail)])).toEqual([
      ['trip', ['Biarritz trip · day 2 of 3', 'Eva in Lyon · day 1 of 2 · Eva']],
      ['birthday', ['Grandma’s birthday']],
      ['other', ['School holidays · until Nov 3 · James']],
    ]);
    expect(plans.rows.map((r) => r.title)).toEqual(['Lunch by the beach']);
    expect(plansCount(plans)).toBe(1);
    // For the day sentence: the birthday's person, and the trip someone (not everyone) is on.
    expect(plans.birthdays).toEqual(['James’s birthday']);
    expect(plans.away).toEqual({ who: 'Eva', place: 'Lyon' });
  });

  it('"Show birthdays" off leaves them out', () => {
    const plans = layoutTodaysPlans([birthday('Eva’s birthday', TODAY)], { ...ctx, showBirthdays: false });
    expect(plans.multiDay.flatMap((g) => g.items)).toEqual([]);
    expect(plans.birthdays).toEqual([]);
  });

  it('FR-007: nothing today gives "Next up" for the first plan within 14 days, with its day and time or slot', () => {
    expect(layoutTodaysPlans([ev({ title: 'Yoga', starts_on: '2026-10-30', ends_on: '2026-10-30', slots: ['evening'] })], ctx).next).toBe('Next up: Yoga, Friday evening.');
    expect(layoutTodaysPlans([at('Dentist', '09:30', '10:00', { starts_on: '2026-10-27', ends_on: '2026-10-27' })], ctx).next).toBe('Next up: Dentist, Tuesday 09:30.');
    expect(layoutTodaysPlans([], ctx).next).toBeNull();
    // Something today: no "Next up".
    expect(layoutTodaysPlans([at('Surf', '16:00', '17:00'), ev({ title: 'Yoga', starts_on: '2026-10-30', ends_on: '2026-10-30' })], ctx).next).toBeNull();
  });

  it('SC-002: a surprise hidden from me shows its cover, never its title; someone else’s private plan is Busy', () => {
    const surprise = at('Gabriel’s surprise party', '19:00', '23:00', {
      members: ['everyone'],
      visibility: 'surprise',
      creator_member_id: eva.id,
      surprise: { hidden_from: [gabriel.id], cover_title: 'Dinner out', cover_note: null },
    });
    const therapist = ev({ title: 'Therapist', slots: ['morning'], members: [eva.id], visibility: 'private', creator_member_id: eva.id });
    const titles = layoutTodaysPlans([surprise, therapist], ctx).rows.map((r) => `${r.title} ${r.sub} ${r.label}`);
    expect(titles.join(' ')).not.toContain('surprise');
    expect(titles.join(' ')).toContain('Dinner out');
    expect(titles.join(' ')).toContain('Busy');
  });

  it('FR-003: "First up" is the next plan with a set time not started yet', () => {
    const plans = layoutTodaysPlans([at('Swim class', '10:30', '11:00'), at('Spa', '17:00', '18:00'), ev({ title: 'Movie night', slots: ['evening'] })], ctx);
    expect(plans.firstUp).toEqual({ title: 'Spa', time: '17:00' });
    expect(layoutTodaysPlans([at('Swim class', '10:30', '11:00')], ctx).firstUp).toBeNull();
  });

  it('FR-003: the day sentence counts and starts with my plans and Everyone’s, not someone else’s or multi-day ones', () => {
    const plans = layoutTodaysPlans(
      [
        at('Eva’s yoga', '14:00', '15:00', { members: [eva.id] }),
        at('James’s swim', '15:00', '16:00', { members: [james.id] }),
        at('Dentist', '16:00', '17:00'),
        at('Dinner', '19:00', '21:00', { members: ['everyone'] }),
        trip('Eva in Lyon', TODAY, '2026-10-26', { members: [eva.id] }),
        ev({ title: 'School holidays', starts_on: '2026-10-20', ends_on: '2026-11-03', ...allDay, members: ['everyone'] }),
      ],
      ctx,
    );
    expect(plans.mine).toBe(2);
    expect(plans.rows).toHaveLength(4);
    expect(plans.firstUp?.title).toBe('Dentist');
  });

  it('FR-005: the block names a member, never Everyone or Others', () => {
    const plans = layoutTodaysPlans(
      [
        ev({ title: 'School holidays', starts_on: '2026-10-20', ends_on: '2026-11-03', ...allDay, members: ['everyone'] }),
        ev({ title: 'Grandparents visit', starts_on: '2026-10-24', ends_on: '2026-10-27', ...allDay, members: ['others'] }),
        ev({ title: 'Camp', starts_on: '2026-10-24', ends_on: '2026-10-27', ...allDay, members: [james.id, 'others'] }),
      ],
      ctx,
    );
    expect(plans.multiDay.find((g) => g.type === 'other')?.items.map((i) => i.label)).toEqual([
      'School holidays · until Nov 3',
      'Grandparents visit · until Oct 27',
      'Camp · until Oct 27 · James',
    ]);
  });
});

describe('daySentence (FR-003, SC-001)', () => {
  const none = { plans: 0, todos: 0, birthdays: [], away: null, firstUp: null, topTodo: null };
  it('an empty day', () => expect(daySentence(none)).toBe('Nothing planned today. Enjoy the quiet.'));
  it('a calm day', () => expect(daySentence({ ...none, plans: 2, todos: 1, firstUp: { title: 'swim class', time: '10:30' } })).toBe('A calm day. First up: swim class at 10:30.'));
  it('a busy day, from 6 plans + to-dos', () =>
    expect(daySentence({ ...none, plans: 5, todos: 1, firstUp: { title: 'swim class', time: '10:30' } })).toBe('Busy day ahead. First up: swim class at 10:30.'));
  it('a birthday', () => expect(daySentence({ ...none, plans: 1, birthdays: ['Grandma’s birthday'] })).toBe('Big day: it’s Grandma’s birthday.'));
  it('a trip', () => expect(daySentence({ ...none, plans: 1, away: { who: 'Eva', place: 'Lyon' } })).toBe('Big day: Eva is in Lyon.'));
  it('a trip without a place', () => expect(daySentence({ ...none, plans: 1, away: { who: 'Eva', place: null } })).toBe('Big day: Eva is away.'));
  it('a birthday and a trip', () =>
    expect(daySentence({ ...none, plans: 5, todos: 4, birthdays: ['Grandma’s birthday'], away: { who: 'Eva', place: 'Lyon' }, firstUp: { title: 'swim class', time: '10:30' } })).toBe(
      'Big day: it’s Grandma’s birthday and Eva is in Lyon. First up: swim class at 10:30.',
    ));
  it('no timed plan left: the top to-do, else nothing', () => {
    expect(daySentence({ ...none, plans: 1, todos: 2, topTodo: 'Water the plants' })).toBe('A calm day. First up: Water the plants.');
    expect(daySentence({ ...none, plans: 1 })).toBe('A calm day.');
  });
});

describe('the recipe card (FR-010–FR-013)', () => {
  it('cooking wins, Tonight only behind its flag, else the latest recipe', () => {
    expect(homeRecipeState(true, 1)).toBe('cooking');
    expect(homeRecipeState(true, 0)).toBe('latest');
    expect(homeRecipeState(true, 0, true)).toBe('tonight');
    expect(homeRecipeState(false, 0)).toBe('none');
  });

  it('SC-003: the timer on the card is the cooking screen’s, to the second (the one ending first)', () => {
    const now = Date.parse('2026-10-25T12:00:00Z');
    const timer = (id: string, recipeId: string, leftMs: number, state: Timer['state'] = 'running') =>
      ({ id, recipeId, state, endsAt: now + leftMs, durationSeconds: 900 }) as unknown as Timer;
    const timers = [timer('a', 'r1', 760_400), timer('b', 'r1', 1_200_000), timer('c', 'r2', 5_000), timer('d', 'r1', 1_000, 'paused')];
    expect(cookTimerFor('r1', timers, now)).toBe('12:41');
    expect(cookTimerFor('r3', timers, now)).toBeNull();
  });
});
