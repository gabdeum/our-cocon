import type { ReactNode } from 'react';
import { View } from 'react-native';
import { calendarWords, weekday } from '@cocon/calendar';
import type { PlacedReminder } from '@cocon/data';
import { HomeCard, HomeCardEmpty, HomeCardFooter, ReminderRow } from '@cocon/ui';
import { detailLine, lateBadge } from '../../lib/reminders';
import { HOME_ROWS } from '../../lib/home';
import { strings } from '../../strings';

const t = strings.home.todos;
const r = strings.reminders;

export interface MyTodosCardViewProps {
  /** The top 3 open (overdue first, then today), then the ones ticked here, struck through. */
  rows: readonly { row: PlacedReminder; done: boolean }[];
  /** Nothing open or just ticked: the empty state. */
  empty: boolean;
  /** The next one after today, for "Next one: …". */
  next: PlacedReminder | null;
  /** All of mine on Home, for "See all {n} to-dos". */
  total: number;
  today: string;
  tz: string;
  use24h: boolean;
  /** Offline: nothing can change (decision 11). */
  readOnly?: boolean;
  onToggle: (row: PlacedReminder, done: boolean) => void;
  onOpen: (row: PlacedReminder) => void;
  onSeeAll: (count: number) => void;
  /** Spec 082: a check-in's row (it opens its form; no tick box), first. */
  renderCheckin?: (row: PlacedReminder, last: boolean) => ReactNode;
}

/**
 * OC-HomeTodosCard (spec 096 FR-008, FR-009): the top 3 of mine, each with a tick box (ticked ones
 * stay struck through until Home is left, then the next moves up) and opening its drawer; a
 * check-in (spec 082) first. No person circle, no ⋮. Shown even when there's nothing to do.
 */
export function MyTodosCardView({ rows, empty, next, total, today, tz, use24h, readOnly, onToggle, onOpen, onSeeAll, renderCheckin }: MyTodosCardViewProps) {
  const nextLine = next ? t.nextOne(next.title, calendarWords.weekdays[weekday(next.due_on)] ?? '') : null;
  return (
    <HomeCard
      title={t.title}
      icon="todo"
      tone="sage"
      testID="home-todos"
      footer={<HomeCardFooter label={total > HOME_ROWS ? t.seeAllCount(total) : t.seeAll} onPress={() => onSeeAll(total)} />}
    >
      {empty ? (
        <HomeCardEmpty title={t.empty} next={nextLine} />
      ) : (
        <View role="list">
          {rows.map(({ row, done }, i) => {
            const last = i === rows.length - 1;
            return (
              <View key={row.id} role="listitem">
                {row.kind === 'checkin' && !done && renderCheckin ? (
                  renderCheckin(row, last)
                ) : (
                  <ReminderRow
                    title={row.title}
                    detail={done ? r.doneJustNow : detailLine(row, { today, tz, use24h, where: 'home' })}
                    done={done}
                    late={lateBadge(row) ?? undefined}
                    onToggle={() => onToggle(row, done)}
                    toggleLabel={done ? r.markNotDone(row.title) : r.markDone(row.title)}
                    disabled={readOnly}
                    last={last}
                    size="home"
                    onOpen={done ? undefined : () => onOpen(row)}
                    openLabel={r.open(row.title)}
                  />
                )}
              </View>
            );
          })}
        </View>
      )}
    </HomeCard>
  );
}
