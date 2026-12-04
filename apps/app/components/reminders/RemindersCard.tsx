import type { ReactNode } from 'react';
import { View } from 'react-native';
import type { PlacedReminder } from '@cocon/data';
import { CalCard, ReminderRow, Text } from '@cocon/ui';
import { detailLine, lateBadge, reminderMember } from '../../lib/reminders';
import type { Member } from '../../lib/session';
import { strings } from '../../strings';

const r = strings.reminders;

export interface RemindersCardProps {
  /** Top 3 open (056 `reminders_home`), then the ones ticked here, struck through. */
  rows: readonly { row: PlacedReminder; done: boolean }[];
  /** Open ones not shown (the title counts them in). */
  moreToday: number;
  members: readonly Member[];
  today: string;
  tz: string;
  use24h: boolean;
  /** Offline: nothing can change (decision 11). */
  readOnly?: boolean;
  onToggle: (row: PlacedReminder, done: boolean) => void;
  /** A row (all of it right of the dot): its drawer, with snooze, edit and delete (spec 058). */
  onOpen: (row: PlacedReminder) => void;
  onAdd: () => void;
  onSeeAll: () => void;
  /** Spec 082: a check-in's row (it opens its form; no tick box). */
  renderCheckin?: (row: PlacedReminder, last: boolean) => ReactNode;
}

/**
 * OC-HomeReminders (spec 057 FR-001): the top 3 reminders, each opening its drawer (spec 058: no ⋮
 * menu, as the calendar's rows), and "See all reminders". The title counts the open ones: "Reminders (5)".
 * Under the greeting, above the calendar card.
 */
export function RemindersCard(p: RemindersCardProps) {
  const open = p.rows.filter((x) => !x.done).length + p.moreToday;
  return (
    <CalCard
        label={r.title}
        header={
          <Text role="heading" aria-level={2} size={20} weight="900">
            {open ? r.titleCount(open) : r.title}
          </Text>
        }
        addLabel={r.newReminder}
        onAdd={p.onAdd}
        addDisabled={p.readOnly}
        footer={{ label: r.seeAll, onPress: p.onSeeAll }}
      >
        {p.rows.length ? (
          <View>
            {p.rows.map(({ row, done }, i) =>
              // Spec 082: a check-in opens its form; it comes first.
              row.kind === 'checkin' && !done && p.renderCheckin ? (
                <View key={row.id}>{p.renderCheckin(row, i === p.rows.length - 1)}</View>
              ) : (
              <ReminderRow
                key={row.id}
                title={row.title}
                detail={done ? r.doneJustNow : detailLine(row, { today: p.today, tz: p.tz, use24h: p.use24h, where: 'home' })}
                member={reminderMember(row.assignee_id, p.members)}
                done={done}
                late={lateBadge(row) ?? undefined}
                onToggle={() => p.onToggle(row, done)}
                toggleLabel={done ? r.markNotDone(row.title) : r.markDone(row.title)}
                disabled={p.readOnly}
                last={i === p.rows.length - 1}
                size="sm"
                onOpen={done ? undefined : () => p.onOpen(row)}
                openLabel={r.open(row.title)}
              />
              ),
            )}
          </View>
        ) : null}
    </CalCard>
  );
}
