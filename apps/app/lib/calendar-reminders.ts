import { useCallback, useEffect, useState } from 'react';
import { addDays, calendarWords, dateLabel, daysBetween, formatTime, timeIn, todayIn, toMinutes, weekday } from '@cocon/calendar';
import type { DoneReminder, PlacedReminder } from '@cocon/data';
import { repeatDatesBetween } from '@cocon/reminders';
import type { DayReminderItem } from '@cocon/ui';
import { strings } from '../strings';
import { deviceStorage, type ChoiceStorage } from './recipe-choices';
import { lateBadge, reminderMember } from './reminders';
import type { Member } from './session';

// Spec 058: reminders among the events in Agenda and Day. The database places each open reminder
// (056: late, sections); this puts it on a calendar day and draws its later repeats, which are
// never stored (FR-003).

const c = strings.calendar.reminders;
const r = strings.reminders;

/** Starts with `reminders`, so 057's ticks and live changes refetch it too (SC-001). */
export const calendarRemindersKey = (familyId: string, from: string, to: string, tz: string) => ['reminders', familyId, 'range', from, to, tz] as const;

/** One reminder on one day of the calendar. */
export interface CalendarReminder {
  /** `{id}|{date}`. */
  key: string;
  date: string;
  /** "HH:MM" in the home time zone; null for any time. */
  time: string | null;
  /** Late and brought to today (FR-002): before everything else that day, oldest first. */
  overdue: boolean;
  /** When it was ticked, for a done one: at the bottom of today, in that order. */
  doneAt?: string;
  /** The reminder as it stands (its open date), for the drawer and the tick. */
  row: PlacedReminder;
  item: DayReminderItem;
}

export interface PlaceContext {
  from: string;
  to: string;
  today: string;
  tz: string;
  members: readonly Member[];
  use24h: boolean;
  /** The header's people filter: member ids, "everyone". */
  hidden: ReadonlySet<string>;
  /** Ticked on this screen: done, at the bottom of today (spec 058). */
  ticked?: ReadonlyMap<string, { row: PlacedReminder }>;
  /** Done earlier today (`loadRemindersDoneToday`): at the bottom of today too, until midnight. */
  done?: readonly DoneReminder[];
  /** Snoozed or deleted on this screen, before the list catches up. */
  gone?: ReadonlySet<string>;
}

/** The first day from `today` on `due_on`'s weekday: a late "Next week" reminder (056 FR-008). */
function nextWeekday(dueOn: string, today: string): string {
  return addDays(today, (weekday(dueOn) - weekday(today) + 7) % 7);
}

/**
 * The day an open reminder shows on: its due day; late ones on today (FR-002), "Next week" ones on
 * their weekday, "Leave it" ones on their due day; a snoozed one on the day it comes back.
 */
export function reminderDay(x: PlacedReminder, today: string, tz: string): string {
  if (x.snoozed && x.snoozed_until) return todayIn(tz, new Date(x.snoozed_until));
  if (x.section !== 'overdue' || x.rollover === 'none') return x.due_on;
  return x.rollover === 'week' ? nextWeekday(x.due_on, today) : today;
}

/** "was due yesterday", "was due Mon" (this past week), "was due Mon, Nov 2". */
function wasDue(dueOn: string, today: string): string {
  const ago = daysBetween(dueOn, today);
  if (ago === 1) return c.wasDueYesterday;
  return r.wasDueLower(ago < 7 ? (calendarWords.weekdaysShort[weekday(dueOn)] ?? '') : dateLabel(dueOn));
}

/**
 * FR-001–FR-003: every reminder on the days from `from` to `to`: each open one where it shows,
 * then its later repeats (the box can't be ticked before their day). Reminders for someone the
 * header hides are left out.
 */
export function placeReminders(rows: readonly PlacedReminder[], ctx: PlaceContext): CalendarReminder[] {
  const ids = new Set(ctx.members.map((m) => m.id));
  const shown = (x: PlacedReminder) => !ctx.hidden.has(x.assignee_id && ids.has(x.assignee_id) ? x.assignee_id : 'everyone');
  const out = new Map<string, CalendarReminder>();
  const add = (x: PlacedReminder, date: string, o: { future: boolean; done: boolean; doneAt?: string; detail?: string; locked?: boolean }) => {
    if (date < ctx.from || date > ctx.to) return;
    const key = o.done ? `${x.id}|done|${x.due_at}` : `${x.id}|${date}`;
    if (out.has(key)) return;
    // A snoozed one comes back at the snooze's time, and isn't late then (056 FR-007).
    const back = x.snoozed && x.snoozed_until ? x.snoozed_until : null;
    const time = x.has_time ? timeIn(ctx.tz, new Date(back ?? x.due_at)) : null;
    const name = reminderMember(x.assignee_id, ctx.members).name;
    const overdue = !o.future && x.section === 'overdue' && date > x.due_on;
    const sub = o.done ? (o.detail ?? r.doneJustNow) : overdue ? c.lateSub(name, wasDue(x.due_on, ctx.today)) : c.sub(time ? formatTime(time, ctx.use24h) : r.anyTime, name);
    const late = o.future || o.done ? null : lateBadge(x);
    // Spec 082: a check-in's title is the app's, in the member's language; it can't be ticked.
    const checkin = x.kind === 'checkin';
    const title = checkin ? strings.checkin.title : x.title;
    out.set(key, {
      key,
      date,
      time,
      overdue,
      doneAt: o.doneAt,
      row: x,
      item: {
        kind: 'reminder',
        key,
        title,
        checkin,
        sub,
        late,
        snoozed: x.snoozed && !o.future && !o.done ? r.snoozedPill : undefined,
        done: o.done,
        future: o.future,
        locked: o.locked,
        toggleLabel: o.future ? c.notYetLabel(title) : o.done ? r.markNotDone(title) : r.markDone(title),
        label: c.rowLabel(title, sub, late),
      },
    });
  };

  // Done today: at the bottom of today, ticked here first ("Done just now"), then the ones loaded ("Done at 15:20").
  for (const t of ctx.ticked?.values() ?? []) if (shown(t.row)) add(t.row, ctx.today, { future: false, done: true, doneAt: '9999' });
  for (const d of ctx.done ?? []) {
    if (!shown(d.row) || ctx.gone?.has(`${d.row.id}|${d.row.due_at}`)) continue;
    add(d.row, ctx.today, { future: false, done: true, doneAt: d.closedAt, detail: r.doneAt(formatTime(timeIn(ctx.tz, new Date(d.closedAt)), ctx.use24h)), locked: d.undo === null });
  }
  for (const x of rows) {
    if (ctx.gone?.has(x.id) || !shown(x)) continue;
    // The list from before the tick: the ticked one is drawn above, and its next date comes with the refetch.
    if (ctx.ticked?.get(x.id)?.row.due_at === x.due_at) continue;
    add(x, reminderDay(x, ctx.today, ctx.tz), { future: false, done: false });
    for (const date of repeatDatesBetween(x, ctx.from, ctx.to, ctx.tz)) add(x, date, { future: true, done: false });
  }
  return [...out.values()];
}

/** After every time of day: done ones go to the bottom (spec 058). */
const DONE_ORDER = 24 * 60 + 1;

/** Where a reminder sorts among a day's rows: late first, then any time (with all-day events), then its time; done last. */
export function reminderOrder(x: Pick<CalendarReminder, 'overdue' | 'time' | 'doneAt'>): number {
  if (x.doneAt) return DONE_ORDER;
  if (x.overdue) return -2;
  return x.time ? toMinutes(x.time) : -1;
}

/**
 * A day's rows in order (FR-001): by `order`, events before reminders at the same time, late
 * reminders oldest first, then by title.
 */
export function compareDayRows(
  a: { order: number; reminder?: CalendarReminder; title: string },
  b: { order: number; reminder?: CalendarReminder; title: string },
): number {
  return (
    a.order - b.order ||
    Number(Boolean(a.reminder)) - Number(Boolean(b.reminder)) ||
    (a.reminder?.doneAt && b.reminder?.doneAt ? a.reminder.doneAt.localeCompare(b.reminder.doneAt) : 0) ||
    (a.reminder && b.reminder ? a.reminder.row.due_at.localeCompare(b.reminder.row.due_at) : 0) ||
    a.title.localeCompare(b.title)
  );
}

// FR-004: Agenda's "Reminders" pill, remembered per person on this device. On at first.
const toggleKey = (userId: string) => `cocon.calendar.reminders.${userId}`;

export async function readAgendaReminders(storage: ChoiceStorage, userId: string): Promise<boolean> {
  try {
    return (await storage.getItem(toggleKey(userId))) !== 'off';
  } catch {
    return true;
  }
}

/** Best effort: if the device refuses, the pill still works, it just isn't remembered. */
export async function writeAgendaReminders(storage: ChoiceStorage, userId: string, on: boolean): Promise<void> {
  try {
    await storage.setItem(toggleKey(userId), on ? 'on' : 'off');
  } catch {
    // Not kept, nothing to say.
  }
}

/** Whether Agenda shows reminders for this person, and the pill's toggle. */
export function useAgendaReminders(userId: string, storage: ChoiceStorage = deviceStorage) {
  // Kept with whose it is, so another person signing in never sees the last one's choice.
  const [stored, setStored] = useState<{ userId: string; on: boolean } | null>(null);
  useEffect(() => {
    let live = true;
    void readAgendaReminders(storage, userId).then((on) => live && setStored({ userId, on }));
    return () => {
      live = false;
    };
  }, [storage, userId]);
  const on = stored?.userId === userId ? stored.on : true;
  const set = useCallback(
    (next: boolean) => {
      setStored({ userId, on: next });
      void writeAgendaReminders(storage, userId, next);
    },
    [storage, userId],
  );
  return [on, set] as const;
}

/** How many reminders show on each day (Month and Week draw a mark, spec 058). */
export function reminderCounts(placed: Iterable<CalendarReminder>): ReadonlyMap<string, number> {
  const counts = new Map<string, number>();
  // The marks are for what's still to do.
  for (const x of placed) if (!x.item.done) counts.set(x.date, (counts.get(x.date) ?? 0) + 1);
  return counts;
}

/** What Agenda and Day need for their reminders; the Calendar tab loads and saves them. */
export interface CalendarReminders {
  /** Open reminders around the days shown (`loadRemindersInRange`); undefined while loading. */
  rows: PlacedReminder[] | undefined;
  ticked: ReadonlyMap<string, { row: PlacedReminder }>;
  /** Done earlier today (spec 058). */
  done?: readonly DoneReminder[];
  gone: ReadonlySet<string>;
  /** Offline: the boxes can't be ticked. */
  readOnly: boolean;
  onTick: (row: PlacedReminder) => void;
  /** Undo of a tick: `dueAt` names the occurrence, for one done earlier today. */
  onUntick: (id: string, dueAt: string) => void;
  /** A later repeat's box, pressed before its day (FR-003). */
  onNotYet: (date: string) => void;
  /** The drawer (057 FR-005); a check-in's form (spec 082). */
  onOpen: (row: PlacedReminder) => void;
  /** Spec 082: a check-in's ⋮ (Later, Skip). */
  onMenu?: (row: PlacedReminder) => void;
  /** Spec 082: the open check-in's line, as on Home ("Cooking mode and groceries · 5 questions"). */
  checkinDetail?: string;
}

/** Spec 082: the ⋮ on a check-in's row; none on a task's. */
export function checkinMenu(x: CalendarReminder | undefined, on: Pick<CalendarReminders, 'onMenu' | 'readOnly'> | undefined) {
  if (!x || !on?.onMenu || on.readOnly || x.row.kind !== 'checkin' || x.item.done) return undefined;
  const open = on.onMenu;
  return { label: strings.checkin.more, onPress: () => open(x.row) };
}

/** A reminder's box: ticks it, unticks it (Undo), or says "Not yet" for a later repeat. */
export function pressReminderBox(x: CalendarReminder, on: Pick<CalendarReminders, 'onTick' | 'onUntick' | 'onNotYet'>): void {
  if (x.item.future) on.onNotYet(x.date);
  else if (x.item.done) on.onUntick(x.row.id, x.row.due_at);
  else on.onTick(x.row);
}

/** Placed for the days shown, with the screen's ticks (Agenda and Day, with their range); none while hidden or loading. */
export function placeForScreen(reminders: CalendarReminders | undefined, ctx: Omit<PlaceContext, 'ticked' | 'gone'>): ReadonlyMap<string, CalendarReminder> {
  const placed = reminders?.rows ? placeReminders(reminders.rows, { ...ctx, ticked: reminders.ticked, done: reminders.done, gone: reminders.gone }) : [];
  return new Map(placed.map((x) => [x.key, x]));
}
