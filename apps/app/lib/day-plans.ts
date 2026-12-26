import { calendarWords, daysBetween, parts, timeLabel, weekday } from '@cocon/calendar';
import type { DayReminderItem, EventListItem, MultiDayGroup } from '@cocon/ui';
import { agendaRow, type AgendaContext } from './calendar-agenda';
import { driverLine, inAllDay, isBirthday } from './calendar-day';
import { longDate, occurrenceKey, whoText, type MonthOccurrence } from './calendar-month';
import { compareDayRows, reminderOrder, type CalendarReminder } from './calendar-reminders';
import { isTravel } from './calendar-travel';
import { strings } from '../strings';

// One day's plans as Home's Today's plans shows them (spec 096 FR-005, FR-006), shared by Home and
// the calendar's day sheet and panel so they always look the same.

const p = strings.home.plans;
const words = calendarWords;

export const isMultiDay = (o: MonthOccurrence) => o.ends_on > o.starts_on;

/** "Jan 4": a multi-day plan's last day (FR-005). */
const monthDay = (date: string) => {
  const { month, day } = parts(date);
  return words.monthDay((words.monthsShort[month - 1] ?? '').replace(/\.$/, ''), day);
};

/** FR-006: "{time or slot} · {who}": the driver line when someone takes someone, else who it's for. */
function rowSub(o: MonthOccurrence, ctx: AgendaContext): string {
  const when = inAllDay(o) ? words.allDay : timeLabel(o, { use24h: ctx.use24h ?? true, slotTimes: ctx.slotTimes });
  const driver = o.view === 'full' ? driverLine(o.responsible_member_id, o.members, ctx.members) : null;
  const who = driver ?? whoText(o.members, ctx.look);
  return who ? p.sub(when, who) : when;
}

export interface DayPlans {
  /** Trips, birthdays, other multi-day plans (empty groups are left out by the block). */
  multiDay: MultiDayGroup[];
  /** The other plans, by start (`order`, all day first) then title. */
  rows: { order: number; title: string; item: EventListItem }[];
}

/** The plans on `date` among `occurrences` (already through `viewFor`). One the engine can't read is left out. */
export function layoutDayPlans(date: string, occurrences: readonly MonthOccurrence[], ctx: AgendaContext): DayPlans {
  const onDay = occurrences.filter((o) => o.starts_on <= date && o.ends_on >= date);
  const birthdays = onDay.filter(isBirthday);
  const several = onDay.filter((o) => isMultiDay(o) && !isBirthday(o));
  // Only a named member: Everyone and Others go without saying here.
  const who = (o: MonthOccurrence) => {
    const named = o.members.filter((id) => id !== 'everyone' && id !== 'others');
    return named.length > 0 ? whoText(named, ctx.look) : '';
  };
  const item = (o: MonthOccurrence, detail: string) => ({ key: occurrenceKey(o), name: o.title, detail, label: `${o.title}${detail}` });
  const multiDay: MultiDayGroup[] = [
    {
      type: 'trip',
      label: p.trips,
      items: several.filter((o) => isTravel(o)).map((o) => item(o, p.tripDetail(daysBetween(o.starts_on, date) + 1, daysBetween(o.starts_on, o.ends_on) + 1, who(o)))),
    },
    // No birth year is stored, so no "{age} today" (032-later).
    { type: 'birthday', label: p.birthdays, items: birthdays.map((o) => item(o, '')) },
    { type: 'other', label: p.severalDays, items: several.filter((o) => !isTravel(o)).map((o) => item(o, p.untilDetail(monthDay(o.ends_on), who(o)))) },
  ];
  const rows = onDay
    .filter((o) => !isMultiDay(o) && !isBirthday(o))
    .flatMap((o) => {
      try {
        const row = agendaRow(o, date, ctx);
        const now = row.item.tag?.label === strings.calendar.day.now ? row.item.tag : null;
        const sub = rowSub(o, ctx);
        return [{ order: row.order, title: o.title, item: { ...row.item, sub, tag: now, label: p.rowLabel([o.title, sub, now?.label ?? '']) } }];
      } catch {
        return [];
      }
    })
    .sort((x, y) => x.order - y.order || x.title.localeCompare(y.title));
  return { multiDay, rows };
}

export interface DaySheet {
  /** "Sunday, October 25". */
  title: string;
  /** "3 plans", "1 plan", "Nothing planned"; with to-dos "2 plans · 1 to-do", "1 to-do". */
  count: string;
  /** How many plans the day has, multi-day ones and birthdays included. */
  plans: number;
  /** The beige block: trips, birthdays, other multi-day plans. */
  multiDay: MultiDayGroup[];
  /** The day's other plans, and its to-dos among them (spec 058). */
  rows: ((EventListItem & { kind?: 'event' }) | DayReminderItem)[];
  /** "Add plan on Sunday, October 25". */
  addLabel: string;
  /** From 600, the panel's add button (spec 070): "+ Add on Sun 25". */
  addOn: string;
}

/**
 * Spec 037 FR-009: the calendar's day sheet and panel, as Home's Today's plans: the multi-day
 * block, then the day's plans with its to-dos among them in Agenda's order (spec 058: late first,
 * any time with the all-day plans, then by time, done last).
 */
export function layoutDaySheet(date: string, occurrences: readonly MonthOccurrence[], ctx: AgendaContext, reminders: readonly CalendarReminder[] = []): DaySheet {
  const s = strings.calendar.month.sheet;
  const day = layoutDayPlans(date, occurrences, ctx);
  const onDay = reminders.filter((x) => x.date === date);
  const rows = [...day.rows, ...onDay.map((x) => ({ order: reminderOrder(x), reminder: x, title: x.row.title, item: x.item }))].sort(compareDayRows).map((r) => r.item);
  const plans = day.rows.length + day.multiDay.reduce((n, g) => n + g.items.length, 0);
  // The count is what's still to do; done ones are listed at the bottom.
  const toDo = onDay.filter((x) => !x.doneAt).length;
  const count = toDo ? strings.calendar.reminders.sheetCount(plans ? s.count(plans) : null, strings.calendar.reminders.count(toDo)) : s.count(plans);
  const title = s.title(words.weekdays[weekday(date)] ?? '', longDate(date));
  const short = `${words.weekdaysShort[weekday(date)] ?? ''} ${Number(date.slice(8))}`;
  return { title, count, plans, multiDay: day.multiDay, rows, addLabel: s.addLabel(title), addOn: strings.calendar.month.panel.addOn(short) };
}
