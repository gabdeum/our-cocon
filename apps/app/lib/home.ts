import { addDays, calendarWords, daysBetween, dateLabel, parts, placeLine, timeLabel, timeRange, toMinutes, weekday, type SlotTimes } from '@cocon/calendar';
import type { StoredEvent } from '@cocon/data';
import type { EventListItem, MultiDayGroup } from '@cocon/ui';
import { agendaRow } from './calendar-agenda';
import { driverLine, inAllDay, isBirthday } from './calendar-day';
import { monthOccurrences, occurrenceKey, whoText, type MemberLook, type MonthOccurrence } from './calendar-month';
import { isTravel } from './calendar-travel';
import { remaining, type Timer } from './timers';
import type { Member } from './session';
import { strings } from '../strings';

const h = strings.home;
const words = calendarWords;

/** Spec 096 FR-007: "Next up" looks this many days ahead (today included). */
export const NEXT_UP_DAYS = 14;
/** Spec 096 FR-006, FR-008, FR-014: each card shows its first three. */
export const HOME_ROWS = 3;
/** Spec 096 FR-003: "Busy day ahead." from this many plans + to-dos. */
export const BUSY_FROM = 6;
/** Spec 096 FR-012: recipe scheduling doesn't exist yet, so "Tonight" stays off (032-later). */
export const HOME_TONIGHT = false;

/** The hero's query: under `recipes`, so a recipe change refetches it (lib/sync.tsx). */
export const homeHeroKey = (familyId: string) => ['recipes', familyId, 'home'] as const;

/** The days Home loads events for: today to today + 13, for Today's plans and its "Next up" (spec 096). */
export const cardWindow = (today: string) => ({ from: today, to: addDays(today, NEXT_UP_DAYS - 1) });

/** Spec 028 FR-007: Good morning 5:00–11:59, Hi 12:00–17:59, Good evening 18:00–4:59. `now` is "HH:MM". */
export function greeting(now: string, firstName: string): string {
  const hour = Number(now.slice(0, 2));
  const g = h.greeting;
  if (hour >= 5 && hour < 12) return g.morning(firstName);
  if (hour >= 12 && hour < 18) return g.day(firstName);
  return g.evening(firstName);
}

/** "Sunday, Oct 25" (OC-HomeV2's date line). */
export const homeDate = (date: string) => dateLabel(date, 'long');

/** The first word of a member's name: "Gabriel" for "Gabriel Demange". */
export const firstName = (displayName: string) => displayName.trim().split(/\s+/)[0] ?? displayName;

export interface PlansContext {
  today: string;
  /** "HH:MM" in the home time zone, for "Now" and "First up". */
  now: string;
  look: MemberLook;
  slotTimes: SlotTimes;
  members: readonly Member[];
  /** The signed-in member: what they may see (`viewFor`). */
  me: Member;
  /** The member's Time format (spec 029); 24-hour when not given. */
  use24h?: boolean;
  /** "Show birthdays" (spec 029): off leaves them out of the block and the day sentence. */
  showBirthdays?: boolean;
}

export interface TodaysPlans {
  /** FR-005: trips, birthdays, other multi-day plans (empty groups are left out by the block). */
  multiDay: MultiDayGroup[];
  /** FR-006: everyone's other plans today, by start. */
  rows: EventListItem[];
  /** FR-007: "Next up: Yoga, Friday evening." when nothing is planned today, else null. */
  next: string | null;
  /** FR-003: today's birthdays (who) and who's away (where), for the day sentence. */
  birthdays: string[];
  away: { who: string; place: string | null } | null;
  /** FR-003: the next plan of mine (mine or Everyone's) with a set time still ahead today. */
  firstUp: { title: string; time: string } | null;
  /** FR-003: today's one-day plans that are mine or Everyone's, for "Busy day ahead." */
  mine: number;
}

const covers = (o: MonthOccurrence, date: string) => o.starts_on <= date && o.ends_on >= date;
/** "Jan 4": a multi-day plan's last day (FR-005). */
const monthDay = (date: string) => {
  const { month, day } = parts(date);
  return words.monthDay((words.monthsShort[month - 1] ?? '').replace(/\.$/, ''), day);
};
const multiDay = (o: MonthOccurrence) => o.ends_on > o.starts_on;
/** A plan that touches me: mine, or Everyone's. */
const isMine = (o: MonthOccurrence, me: string) => o.members.includes('everyone') || o.members.includes(me);

/** A member id's first name; Everyone and Others by their words. */
function nameOf(id: string, members: readonly Member[]): string | null {
  if (id === 'everyone') return strings.calendar.header.everyone;
  if (id === 'others') return null;
  const m = members.find((x) => x.id === id);
  return m ? firstName(m.display_name) : null;
}

/** "Eva", "Eva and James" (spec 096 FR-003's "{member}"). */
const people = (ids: readonly string[], members: readonly Member[]) =>
  h.day.people(ids.map((id) => nameOf(id, members)).filter((n): n is string => Boolean(n)));

/** FR-006: "{time or slot} · {who}": the driver line when someone takes someone, else who it's for. */
function rowSub(o: MonthOccurrence, ctx: PlansContext): string {
  const when = inAllDay(o) ? words.allDay : timeLabel(o, { use24h: ctx.use24h ?? true, slotTimes: ctx.slotTimes });
  const driver = o.view === 'full' ? driverLine(o.responsible_member_id, o.members, ctx.members) : null;
  const who = driver ?? whoText(o.members, ctx.look);
  return who ? h.plans.sub(when, who) : when;
}

/**
 * Spec 096 FR-005–FR-007, FR-003: Today's plans from the family's events for today and the next 13
 * days, as the signed-in member may see them (`viewFor` in `monthOccurrences`: someone else's
 * private plan is "Busy"; a surprise hidden from them shows its cover).
 */
export function layoutTodaysPlans(events: readonly StoredEvent[], ctx: PlansContext): TodaysPlans {
  const { today } = ctx;
  const { from, to } = cardWindow(today);
  const occurrences = monthOccurrences(events, from, to, ctx.me.id, new Set());
  const todays = occurrences.filter((o) => covers(o, today));
  const birthdaysToday = todays.filter((o) => isBirthday(o) && ctx.showBirthdays !== false);
  const trips = todays.filter((o) => isTravel(o) && multiDay(o));
  const others = todays.filter((o) => multiDay(o) && !isTravel(o) && !isBirthday(o));
  const inBlock = new Set([...birthdaysToday, ...trips, ...others].map(occurrenceKey));

  const p = h.plans;
  // Only a named member: Everyone and Others go without saying here.
  const who = (o: MonthOccurrence) => {
    const named = o.members.filter((id) => id !== 'everyone' && id !== 'others');
    return named.length > 0 ? whoText(named, ctx.look) : '';
  };
  const item = (o: MonthOccurrence, detail: string) => ({ key: occurrenceKey(o), name: o.title, detail, label: `${o.title}${detail}` });
  const groups: MultiDayGroup[] = [
    {
      type: 'trip',
      label: p.trips,
      items: trips.map((o) => item(o, p.tripDetail(daysBetween(o.starts_on, today) + 1, daysBetween(o.starts_on, o.ends_on) + 1, who(o)))),
    },
    // No birth year is stored, so no "{age} today" (032-later).
    { type: 'birthday', label: p.birthdays, items: birthdaysToday.map((o) => item(o, '')) },
    {
      type: 'other',
      label: p.severalDays,
      items: others.map((o) => item(o, p.untilDetail(monthDay(o.ends_on), who(o)))),
    },
  ];

  const rows = todays
    .filter((o) => !inBlock.has(occurrenceKey(o)) && !isBirthday(o))
    .flatMap((o) => {
      try {
        const row = agendaRow(o, today, ctx);
        const now = row.item.tag?.label === strings.calendar.day.now ? row.item.tag : null;
        const sub = rowSub(o, ctx);
        return [{ order: row.order, item: { ...row.item, sub, tag: now, label: p.rowLabel([o.title, sub, now?.label ?? '']) } }];
      } catch {
        return [];
      }
    })
    .sort((x, y) => x.order - y.order || x.item.title.localeCompare(y.item.title))
    .map((r) => r.item);

  // FR-003 "First up": the next plan with a set time that hasn't started yet.
  const nowMin = toMinutes(ctx.now);
  const timed = todays
    .filter((o) => o.time_type === 'custom' && !multiDay(o) && !inBlock.has(occurrenceKey(o)) && isMine(o, ctx.me.id))
    .map((o) => ({ o, range: timeRange(o, ctx.slotTimes) }))
    .filter((x): x is { o: MonthOccurrence; range: { start: string; end: string } } => x.range !== null && toMinutes(x.range.start) > nowMin)
    .sort((x, y) => toMinutes(x.range.start) - toMinutes(y.range.start));
  const first = timed[0];

  // FR-007: the next plan after today, within 14 days.
  const later = occurrences
    .filter((o) => o.starts_on > today && !isBirthday(o))
    .sort((x, y) => x.starts_on.localeCompare(y.starts_on) || (timeRange(x, ctx.slotTimes)?.start ?? '').localeCompare(timeRange(y, ctx.slotTimes)?.start ?? ''))[0];
  const next =
    rows.length === 0 && later
      ? p.nextUp(later.title, words.weekdays[weekday(later.starts_on)] ?? '', inAllDay(later) ? '' : timeLabel(later, { use24h: ctx.use24h ?? true, slotTimes: ctx.slotTimes }).toLocaleLowerCase())
      : null;

  // FR-003: a birthday's person (its one member, else its title) and the first trip someone's away on.
  const birthdays = birthdaysToday.map((o) => {
    const ids = o.members.filter((id) => id !== 'everyone' && id !== 'others');
    const name = ids.length === 1 ? nameOf(ids[0] ?? '', ctx.members) : null;
    return name ? h.day.birthdayOf(name) : o.title;
  });
  const awayTrip = trips.find((o) => !o.members.includes('everyone'));
  const away = awayTrip ? { who: people(awayTrip.members, ctx.members), place: awayTrip.location ? placeLine(awayTrip.location) : null } : null;

  return {
    multiDay: groups,
    rows,
    next,
    birthdays,
    away,
    firstUp: first ? { title: first.o.title, time: timeLabel(first.o, { use24h: ctx.use24h ?? true, slotTimes: ctx.slotTimes }) } : null,
    mine: todays.filter((o) => !multiDay(o) && !isBirthday(o) && !inBlock.has(occurrenceKey(o)) && isMine(o, ctx.me.id)).length,
  };
}

/** FR-004: the Plans quick button counts today's plans, not multi-day plans or birthdays. */
export const plansCount = (plans: Pick<TodaysPlans, 'rows'>) => plans.rows.length;

export interface DaySentenceInput {
  /** Today's one-day plans that are mine or Everyone's (`TodaysPlans.mine`). */
  plans: number;
  /** My open to-dos due today or overdue. */
  todos: number;
  birthdays: readonly string[];
  away: TodaysPlans['away'];
  firstUp: TodaysPlans['firstUp'];
  /** The top to-do's title, if any. */
  topTodo: string | null;
}

/** Spec 096 FR-003: the sentence under the greeting. */
export function daySentence({ plans, todos, birthdays, away, firstUp, topTodo }: DaySentenceInput): string {
  const d = h.day;
  if (plans === 0 && todos === 0) return d.quiet;
  const awayPart = away ? (away.place ? d.isIn(away.who, away.place) : d.isAway(away.who)) : null;
  const opening = birthdays.length > 0 || awayPart ? d.big(birthdays, awayPart) : plans + todos >= BUSY_FROM ? d.busy : d.calm;
  const then = firstUp ? d.firstUpAt(firstUp.title, firstUp.time) : topTodo ? d.firstUp(topTodo) : null;
  return then ? `${opening} ${then}` : opening;
}

export type HomeRecipeKind = 'cooking' | 'tonight' | 'latest' | 'none';

/** FR-010–FR-013: what the recipe card shows. Cooking wins; Tonight only behind its flag. */
export function homeRecipeState(hasHero: boolean, cooking: number, tonight = HOME_TONIGHT): HomeRecipeKind {
  if (cooking > 0) return 'cooking';
  if (tonight) return 'tonight';
  return hasHero ? 'latest' : 'none';
}

/**
 * FR-013: the timer running on this phone for a recipe being cooked, as "12:40" (timers live on
 * each phone; other phones show who started cooking instead). The one ending first.
 */
export function cookTimerFor(recipeId: string, timers: readonly Timer[], now: number): string | null {
  const left = timers
    .filter((t) => t.recipeId === recipeId && t.state === 'running')
    .map((t) => remaining(t, now))
    .sort((a, b) => a - b)[0];
  if (left === undefined) return null;
  const s = Math.max(0, left);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
