import { useState, type RefObject } from 'react';
import type { HostInstance } from 'react-native';
import { addDays } from '@cocon/calendar';
import type { PlacedReminder } from '@cocon/data';
import { BottomSheet, DateGrid, ListGroup, ListRow } from '@cocon/ui';
import { firstOfMonth, weekdayLetters } from '../../lib/calendar-month';
import { useCheckinActions } from '../../lib/checkins';
import { dateGridMonth, shiftMonth } from '../../lib/event-form';
import { useReminderContext } from '../../lib/reminder-actions';
import { snoozeChoices } from '../../lib/reminders';
import { strings } from '../../strings';

const k = strings.checkin;
const r = strings.reminders;

/**
 * Spec 082 FR-005 (A3): the check-in row's ⋮, a menu sheet over Home, Reminders or the calendar.
 * Later: the drawer's snooze choices (and Pick a date…). Skip: no confirmation; the toast has Undo.
 */
export function CheckinMenu({ row, onClose, anchorRef }: { row: PlacedReminder; onClose: () => void; anchorRef?: RefObject<HostInstance | null> }) {
  const ctx = useReminderContext();
  const actions = useCheckinActions();
  const [picking, setPicking] = useState<string | null>(null);
  const choices = snoozeChoices(row, { now: new Date(), tz: ctx.tz, use24h: ctx.use24h, style: 'drawer' });
  const later = (option: Parameters<typeof actions.later>[1], picked?: string) => {
    onClose();
    void actions.later(row, option, picked);
  };
  const grid = picking ? dateGridMonth(picking, addDays(ctx.today, 1), ctx.weekStartsOn, addDays(ctx.today, 1)) : null;
  return (
    <>
      <BottomSheet visible={!picking} kind="menu" anchorRef={anchorRef} returnFocusRef={anchorRef} onClose={onClose} title={k.title} closeLabel={r.close}>
        <ListGroup title={k.later}>
          {choices.map((c) => (
            <ListRow key={c.option} title={c.label} trailing={{ kind: 'value', text: c.detail }} onPress={() => later(c.option)} />
          ))}
          <ListRow title={r.snooze.date} trailing={{ kind: 'chevron', text: r.calendar }} onPress={() => setPicking(firstOfMonth(addDays(ctx.today, 1)))} last />
        </ListGroup>
        <ListGroup>
          <ListRow
            title={k.skip}
            onPress={() => {
              onClose();
              void actions.skip(row);
            }}
            last
          />
        </ListGroup>
      </BottomSheet>
      {picking && grid ? (
        <BottomSheet visible onClose={() => setPicking(null)} title={r.pickDate} closeLabel={r.close}>
          <DateGrid
            title={grid.title}
            weekdays={weekdayLetters(ctx.weekStartsOn)}
            weeks={grid.weeks}
            selected={null}
            onSelect={(date) => {
              setPicking(null);
              later('date', date);
            }}
            previous={{ label: r.previousMonth, onPress: () => setPicking(shiftMonth(picking, -1)) }}
            next={{ label: r.nextMonth, onPress: () => setPicking(shiftMonth(picking, 1)) }}
          />
        </BottomSheet>
      ) : null}
    </>
  );
}
