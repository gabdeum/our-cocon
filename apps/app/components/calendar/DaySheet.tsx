import { useMemo } from 'react';
import { View } from 'react-native';
import { BottomSheet, CheckinRow, EventListRow, HomeCardEmpty, HomeCardSurface, IconButton, MultiDayBlock, ReminderRow, TogglePill, type DayReminderItem } from '@cocon/ui';
import type { DayViewContext } from '../../lib/calendar-day';
import type { MonthOccurrence } from '../../lib/calendar-month';
import { checkinMenu, placeForScreen, pressReminderBox, type CalendarReminder, type CalendarReminders } from '../../lib/calendar-reminders';
import { layoutDaySheet, type DaySheet as DaySheetLayout } from '../../lib/day-plans';
import { strings } from '../../strings';

const s = strings.calendar.month.sheet;

export interface DayContentProps {
  date: string;
  /** The visible events around the day (already through `viewFor` and the header's filter). */
  occurrences: readonly MonthOccurrence[];
  ctx: DayViewContext;
  /** The family's home time zone. */
  timeZone: string;
  /** The header's people filter, for the reminders. */
  hidden: ReadonlySet<string>;
  /** Spec 058: the day's reminders, and the "Reminders" toggle beside the title. */
  reminders?: CalendarReminders;
  showReminders: boolean;
  onShowReminders: (on: boolean) => void;
  onOpenEvent: (key: string) => void;
}

export interface DaySheetProps extends DayContentProps {
  onClose: () => void;
  onAdd: () => void;
}

/** One day's title, count and rows, with its reminders among the events (spec 058): the sheet's and, from 600, Month's panel's. */
export function useDayContent({ date, occurrences, ctx, timeZone, hidden, reminders, showReminders }: DayContentProps) {
  const placed = useMemo(
    () => placeForScreen(showReminders ? reminders : undefined, { from: date, to: date, today: ctx.today, tz: timeZone, members: ctx.members, use24h: ctx.use24h ?? true, hidden }),
    [showReminders, reminders, date, ctx.today, timeZone, ctx.members, ctx.use24h, hidden],
  );
  const sheet = useMemo(() => layoutDaySheet(date, occurrences, ctx, [...placed.values()]), [date, occurrences, ctx, placed]);
  return { sheet, placed };
}

/** The Reminders toggle beside a day's title (spec 058), when the calendar has reminders. */
export function DayRemindersToggle({ reminders, showReminders, onShowReminders }: Pick<DayContentProps, 'reminders' | 'showReminders' | 'onShowReminders'>) {
  return reminders ? <TogglePill label={strings.calendar.reminders.toggle} icon="alarm" selected={showReminders} onPress={() => onShowReminders(!showReminders)} /> : null;
}

interface DayCardProps {
  sheet: DaySheetLayout;
  placed: ReadonlyMap<string, CalendarReminder>;
  reminders?: CalendarReminders;
  onOpenEvent: (key: string) => void;
  /** Closes what holds the card before a to-do's drawer opens over it (a sheet of its own). */
  onLeave?: () => void;
}

/**
 * One day in Home's card (OC-CalMonth.md › Day sheet): the block of trips, birthdays and multi-day
 * plans, then Home's plan and to-do rows in one list. The day's title is above the card.
 */
export function DayCard({ sheet, placed, reminders, onOpenEvent, onLeave }: DayCardProps) {
  const block = sheet.multiDay.some((g) => g.items.length > 0);
  return (
    <HomeCardSurface className={block ? 'pt-14' : 'pt-6'}>
      <MultiDayBlock groups={sheet.multiDay} onOpen={onOpenEvent} />
      {sheet.rows.length > 0 ? (
        <View role="list" className="pb-4">
          {sheet.rows.map((row, i) => {
            const last = i === sheet.rows.length - 1;
            if (row.kind !== 'reminder') return <EventListRow key={row.key} event={row} size="home" last={last} onPress={() => onOpenEvent(row.key)} />;
            const x = placed.get(row.key);
            return x && reminders ? (
              <View key={row.key} role="listitem">
                <DayTodo item={row} x={x} reminders={reminders} last={last} onLeave={onLeave} />
              </View>
            ) : null;
          })}
        </View>
      ) : block ? (
        <View className="h-8" />
      ) : (
        <HomeCardEmpty title={s.empty} />
      )}
    </HomeCardSurface>
  );
}

/** A to-do as in Home's My to-dos, saying who it's for (the calendar shows everyone's). */
function DayTodo({ item, x, reminders, last, onLeave }: { item: DayReminderItem; x: CalendarReminder; reminders: CalendarReminders; last: boolean; onLeave?: () => void }) {
  const open = () => {
    onLeave?.();
    reminders.onOpen(x.row);
  };
  if (item.checkin && !item.done) return <DayCheckin x={x} reminders={reminders} last={last} onOpen={open} onLeave={onLeave} />;
  return (
    <ReminderRow
      title={item.title}
      detail={item.sub}
      done={item.done}
      future={item.future}
      late={item.late ?? undefined}
      snoozed={item.snoozed}
      onToggle={() => pressReminderBox(x, reminders)}
      toggleLabel={item.toggleLabel}
      disabled={reminders.readOnly || item.locked}
      onOpen={item.done ? undefined : open}
      openLabel={item.label}
      size="home"
      last={last}
    />
  );
}

/** Spec 082: a check-in, as on Home; its menu is a sheet of its own, as the drawer. */
function DayCheckin({ x, reminders, last, onOpen, onLeave }: { x: CalendarReminder; reminders: CalendarReminders; last: boolean; onOpen: () => void; onLeave?: () => void }) {
  const menu = checkinMenu(x, { readOnly: reminders.readOnly, onMenu: reminders.onMenu && ((r) => (onLeave?.(), reminders.onMenu?.(r))) });
  return (
    <CheckinRow title={x.item.title} detail={reminders.checkinDetail ?? ''} tag={strings.checkin.tag} snoozed={x.item.snoozed} onOpen={onOpen} openLabel={strings.checkin.open} onMenu={menu?.onPress} menuLabel={menu?.label} last={last} />
  );
}

/**
 * Spec 037 FR-009 (OC-CalMonth.md › Day sheet): one day of the month grid (and since 058 of the
 * week), its plans and to-dos in Home's card, and a round add button.
 */
export function DaySheet(p: DaySheetProps) {
  const { sheet, placed } = useDayContent(p);
  return (
    <BottomSheet
      visible
      onClose={p.onClose}
      title={sheet.title}
      lead={sheet.count}
      closeLabel={s.close}
      headerAction={
        <View className="flex-row gap-8">
          <DayRemindersToggle {...p} />
          <IconButton variant="soft" icon="close" label={s.close} onPress={p.onClose} />
        </View>
      }
      floating={<IconButton variant="fab" icon="plus" iconSize={28} label={sheet.addLabel} onPress={p.onAdd} />}
    >
      <DayCard sheet={sheet} placed={placed} reminders={p.reminders} onOpenEvent={p.onOpenEvent} onLeave={p.onClose} />
    </BottomSheet>
  );
}
