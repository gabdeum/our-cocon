import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { loadNextReminder, loadRemindersHome } from '@cocon/data';
import { useOnline } from '../../lib/online';
import { useReminderActions, useReminderContext } from '../../lib/reminder-actions';
import { FETCH_ON_OPEN, freshReminders, remindersHomeKey } from '../../lib/reminders';
import { HOME_ROWS } from '../../lib/home';
import { ReminderDrawerHost, type OpenDrawer } from '../reminders/ReminderDrawerHost';
import { CheckinReminderRow } from '../checkin/CheckinReminderRow';
import { MyTodosCardView } from './MyTodosCardView';

/** Spec 096: Home's "My to-dos" query (`reminders_home` with mine), under `['reminders', family]` so every change refetches it. */
export const myTodosKey = (familyId: string, tz: string) => [...remindersHomeKey(familyId, tz), 'mine'] as const;

/**
 * Spec 096 FR-004, FR-008: my open to-dos on Home (mine and Everyone's, overdue first, then today),
 * shared by the card and the To-dos quick button so their numbers agree. Undefined while loading.
 */
export function useMyTodos() {
  const ctx = useReminderContext();
  const online = useOnline();
  const enabled = ctx.familyId !== null;
  const home = useQuery({
    queryKey: myTodosKey(ctx.familyId ?? '', ctx.tz),
    queryFn: () => loadRemindersHome(ctx.client, ctx.scheduleTz, { mine: true }),
    enabled: enabled && ctx.scheduleReady,
    ...FETCH_ON_OPEN,
  });
  // Not the copy saved on the device while online: a reload would show what has since been done.
  return freshReminders(home, online);
}

export interface MyTodosCardProps {
  /** "See all to-dos": the Reminders screen on Mine. */
  onSeeAll: (count: number) => void;
}

/** Spec 096 FR-008, FR-009: My to-dos with its data, live (`reminders_home` with mine). */
export function MyTodosCard({ onSeeAll }: MyTodosCardProps) {
  const ctx = useReminderContext();
  const online = useOnline();
  const data = useMyTodos();
  const actions = useReminderActions(ctx);
  const [drawer, setDrawer] = useState<OpenDrawer | null>(null);
  const open = (data?.rows ?? []).filter((x) => !actions.ticked.has(x.id) && !actions.hidden.has(x.id)).slice(0, HOME_ROWS);
  const done = [...actions.ticked.values()].filter((x) => x.row.on_home).map((x) => x.row);
  const empty = data !== undefined && open.length === 0 && done.length === 0;
  const next = useQuery({
    queryKey: [...myTodosKey(ctx.familyId ?? '', ctx.tz), 'next'],
    queryFn: () => loadNextReminder(ctx.client, ctx.scheduleTz),
    enabled: empty && ctx.familyId !== null,
    ...FETCH_ON_OPEN,
  });
  return (
    <>
      <MyTodosCardView
        rows={[...open.map((row) => ({ row, done: false })), ...done.map((row) => ({ row, done: true }))]}
        empty={empty}
        next={next.data ?? null}
        total={data?.total ?? 0}
        today={ctx.today}
        tz={ctx.tz}
        use24h={ctx.use24h}
        readOnly={!online}
        onToggle={(row, isDone) => void (isDone ? actions.untick(row.id) : actions.tick(row, 'home'))}
        onOpen={(row) => setDrawer({ row, source: 'home' })}
        onSeeAll={onSeeAll}
        renderCheckin={(row, last) => <CheckinReminderRow row={row} today={ctx.today} tz={ctx.tz} use24h={ctx.use24h} readOnly={!online} last={last} />}
      />
      {drawer ? <ReminderDrawerHost open={drawer} ctx={ctx} actions={actions} onClose={() => setDrawer(null)} /> : null}
    </>
  );
}
