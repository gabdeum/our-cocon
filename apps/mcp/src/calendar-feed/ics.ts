import ical, { escape, ICalCalendarMethod, ICalEventRepeatingFreq, ICalWeekday, type ICalCalendar, type ICalRepeatingOptions } from 'ical-generator';
import { DateTime } from 'luxon';
import { tzlib_get_ical_block } from 'timezones-ical-library';
import { addDays, daysBetween, DEFAULT_SLOT_TIMES, timeRange } from '@cocon/calendar';
import type { OutgoingPlan, OutgoingPlanException, Recurrence, SlotKey, SlotTimes, TimeType } from '@cocon/schemas';
import { notesToCalendarText } from '@cocon/schemas/notes-markdown';
import { feedWordsByLanguage, type FeedLanguage } from './words.js';

/**
 * Spec 098: Plans as an iCalendar file (RFC 5545), for a subscribed calendar (FR-004–FR-009) or
 * one Plan's "Add to calendar" (FR-013). Built with ical-generator, never by hand. Every Plan's
 * times are written in the family's time zone with a VTIMEZONE, so a calendar app places them
 * right across a daylight-saving change.
 *
 * Only what a calendar shows goes out: title, place, when, a link back, and the notes when asked.
 * Never people, emails, member ids or alerts (FR-009). The same input always gives the same bytes
 * (DTSTAMP is the Plan's last change, not now), so the feed's ETag holds (FR-011).
 */

export interface IcsInput {
  /** The calendar's name (X-WR-CALNAME); null for one Plan's file. */
  name: string | null;
  language: FeedLanguage;
  timeZone: string;
  slotTimes: SlotTimes | null;
  /** Notes are already null when the calendar leaves them out; this adds nothing they don't have. */
  plans: readonly OutgoingPlan[];
  /** The app's address, for links back (FR-007). */
  appUrl: string;
  /** One Plan's file: METHOD:PUBLISH, and its link opens on this date. */
  single?: { date: string };
}

/** SEQUENCE counts seconds since this day, so each edit (a later updated_at) raises it (Q12). */
const SEQUENCE_EPOCH = Date.UTC(2026, 0, 1);

const WEEKDAYS = [ICalWeekday.SU, ICalWeekday.MO, ICalWeekday.TU, ICalWeekday.WE, ICalWeekday.TH, ICalWeekday.FR, ICalWeekday.SA];

/** The fields of a Plan (or one changed date of it) that say what and when. */
interface Shown {
  title: string;
  location: string | null;
  notes: string | null;
  starts_on: string;
  ends_on: string;
  time_type: TimeType;
  slots: SlotKey[];
  start_time: string | null;
  end_time: string | null;
}

/** An event's page in the app, on one of its dates (as the MCP tools link to it). */
export const planLink = (appUrl: string, id: string, date: string) => `${appUrl}/calendar/${id}?date=${date}`;

/** The VTIMEZONE block for a zone, or nothing for one the library doesn't know (times are still right in UTC-aware clients). */
function vtimezone(tz: string): string | null {
  try {
    const block = tzlib_get_ical_block(tz);
    return Array.isArray(block) && block[0] ? block[0] : null;
  } catch {
    return null;
  }
}

/** When a Plan happens: dates for all-day Plans (end exclusive), wall-clock times in the family's zone otherwise. */
function when(s: Shown, timeZone: string, slotTimes: SlotTimes) {
  const range = timeRange({ time_type: s.time_type, slots: s.slots, start_time: s.start_time, end_time: s.end_time }, slotTimes);
  if (!range) {
    return { allDay: true, start: day(s.starts_on, timeZone), end: day(addDays(s.ends_on, 1), timeZone) };
  }
  const start = at(s.starts_on, range.start, timeZone);
  // "24:00" ends the day: midnight the next day (Q12).
  const end = range.end === '24:00' ? at(addDays(s.ends_on, 1), '00:00', timeZone) : at(s.ends_on, range.end, timeZone);
  return { allDay: false, start, end };
}

const day = (date: string, zone: string) => DateTime.fromISO(date, { zone });
const at = (date: string, time: string, zone: string) => DateTime.fromISO(`${date}T${time.slice(0, 5)}`, { zone });
const utc = (iso: string) => DateTime.fromISO(iso, { zone: 'utc' });

function sequence(updatedAt: string): number {
  return Math.max(0, Math.floor((Date.parse(updatedAt) - SEQUENCE_EPOCH) / 1000));
}

/** The series' repeat rule (FR-006): the engine's rules as RRULE parts. */
function rule(r: Recurrence, s: Shown, timeZone: string): ICalRepeatingOptions {
  const out: ICalRepeatingOptions = { freq: ICalEventRepeatingFreq.DAILY };
  const [, month, dayOfMonth] = s.starts_on.split('-').map(Number);
  switch (r.freq) {
    case 'daily':
      break;
    case 'weekly':
    case 'biweekly': {
      out.freq = ICalEventRepeatingFreq.WEEKLY;
      if (r.freq === 'biweekly') out.interval = 2;
      const days = [...new Set(r.weekdays ?? [DateTime.fromISO(s.starts_on).weekday % 7])].sort((a, b) => a - b);
      out.byDay = days.map((d) => WEEKDAYS[d] as ICalWeekday);
      // The app counts weeks from the Sunday of the start's week, the same on every device.
      out.startOfWeek = ICalWeekday.SU;
      break;
    }
    case 'monthly':
      out.freq = ICalEventRepeatingFreq.MONTHLY;
      // Months without that day are skipped, as the engine does (RFC 5545 ignores invalid dates).
      out.byMonthDay = [dayOfMonth as number];
      break;
    case 'yearly':
      out.freq = ICalEventRepeatingFreq.YEARLY;
      out.byMonth = [month as number];
      out.byMonthDay = [dayOfMonth as number];
      break;
  }
  if (r.ends.type === 'after') out.count = r.ends.count;
  // UNTIL: the date itself for all-day Plans; for timed ones, the end of that day in the family's
  // zone (written in UTC), so the last date is kept.
  if (r.ends.type === 'on') out.until = s.time_type === 'all_day' ? day(r.ends.date, timeZone) : at(r.ends.date, '23:59', timeZone);
  return out;
}

/** A changed date's fields over the series', moved as the engine moves them (recurrence.ts expand). */
function changed(plan: Shown, x: OutgoingPlanException): Shown {
  const span = daysBetween(plan.starts_on, plan.ends_on);
  const o = (x.override ?? {}) as Partial<Record<keyof Shown, unknown>>;
  const moved = typeof o.starts_on === 'string' ? o.starts_on : x.occurrence_date;
  const pick = <K extends keyof Shown>(k: K): Shown[K] => (k in o ? (o[k] as Shown[K]) : plan[k]);
  return {
    title: pick('title'),
    location: pick('location'),
    notes: pick('notes'),
    starts_on: moved,
    ends_on: typeof o.ends_on === 'string' ? o.ends_on : addDays(moved, span),
    time_type: pick('time_type'),
    slots: pick('slots'),
    start_time: pick('start_time'),
    end_time: pick('end_time'),
  };
}

/** The Plans as one .ics file. */
export function buildIcs(input: IcsInput): string {
  const words = feedWordsByLanguage[input.language] ?? feedWordsByLanguage.en;
  const slotTimes = input.slotTimes ?? DEFAULT_SLOT_TIMES;
  const tz = input.timeZone;
  const cal: ICalCalendar = ical({
    prodId: { company: 'Our Cocon', product: 'Calendar feed', language: 'EN' },
    // ical-generator writes these two as given: escape them (a name can hold a comma or a line break).
    name: input.name === null ? null : escape(input.name.replace(/\s+/g, ' '), false),
    description: input.single ? null : escape(`${words.plansFrom} — ${input.appUrl}/calendar`, false),
    // Times carry their own TZID; the calendar itself stays in UTC so DTSTAMP and UNTIL are UTC.
    timezone: { name: null, generator: vtimezone },
    ttl: input.single ? null : 3600,
    method: input.single ? ICalCalendarMethod.PUBLISH : null,
  });
  if (!input.single) cal.x('X-WR-TIMEZONE', tz);

  const add = (uid: string, s: Shown, updatedAt: string, link: string, extra: { recurrenceId?: DateTime; repeating?: ICalRepeatingOptions } = {}) => {
    const w = when(s, tz, slotTimes);
    const notes = s.notes ? notesToCalendarText(s.notes) : '';
    cal.createEvent({
      id: uid,
      sequence: sequence(updatedAt),
      stamp: utc(updatedAt),
      lastModified: utc(updatedAt),
      timezone: tz,
      allDay: w.allDay,
      start: w.start,
      end: w.end,
      summary: s.title,
      location: s.location || null,
      url: link,
      description: notes ? `${words.openIn} ${link}\n\n${notes}` : `${words.openIn} ${link}`,
      ...(extra.recurrenceId ? { recurrenceId: extra.recurrenceId } : {}),
      ...(extra.repeating ? { repeating: extra.repeating } : {}),
    });
  };

  for (const plan of input.plans) {
    const linkDate = (date: string) => (input.single ? input.single.date : date);
    if (plan.recurrence && plan.matches) {
      // A ticked series: its rule, the dates that don't go out, and each changed date on its own.
      const original = (date: string) => {
        const w = when({ ...plan, starts_on: date, ends_on: date }, tz, slotTimes);
        return w.start;
      };
      const repeating = rule(plan.recurrence, plan, tz);
      const out = plan.exceptions.filter((x) => x.cancelled || !x.matches);
      if (out.length) repeating.exclude = out.map((x) => original(x.occurrence_date));
      add(`${plan.id}@ourcocon.com`, plan, plan.updated_at, planLink(input.appUrl, plan.id, linkDate(plan.starts_on)), { repeating });
      for (const x of plan.exceptions) {
        if (x.cancelled || !x.matches) continue;
        const s = changed(plan, x);
        add(`${plan.id}@ourcocon.com`, s, x.updated_at, planLink(input.appUrl, plan.id, linkDate(x.occurrence_date)), {
          recurrenceId: original(x.occurrence_date),
        });
      }
    } else if (plan.matches) {
      add(`${plan.id}@ourcocon.com`, plan, plan.updated_at, planLink(input.appUrl, plan.id, linkDate(plan.starts_on)));
    } else {
      // A series that isn't ticked: only its ticked dates, each a Plan of its own (Q7).
      for (const x of plan.exceptions) {
        if (x.cancelled || !x.matches) continue;
        add(`${plan.id}-${x.occurrence_date}@ourcocon.com`, changed(plan, x), x.updated_at, planLink(input.appUrl, plan.id, linkDate(x.occurrence_date)));
      }
    }
  }
  return cal.toString();
}

/** One Plan's file name: its title without anything a file system or a header would choke on. */
export function icsFileName(title: string): string {
  const clean = [...title.normalize('NFC')]
    .map((c) => (c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127 ? ' ' : c))
    .join('')
    .replace(/["\\/:*?<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80)
    .trim();
  return `${clean || 'Plan'}.ics`;
}
