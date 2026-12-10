import { View } from 'react-native';
import { EventListRow, HomeCard, HomeCardEmpty, HomeCardFooter, MultiDayBlock } from '@cocon/ui';
import { HOME_ROWS, type TodaysPlans } from '../../lib/home';
import { strings } from '../../strings';

const p = strings.home.plans;

export interface TodaysPlansCardProps {
  plans: TodaysPlans;
  /** A row or a multi-day line: its occurrence key. */
  onOpen: (key: string, from: 'today' | 'multi_day') => void;
  /** "See all …": the agenda at today, with how many plans today. */
  onSeeAll: (count: number) => void;
}

/**
 * OC-HomePlansCard (spec 096 FR-005–FR-007): the multi-day block (trips, birthdays, other
 * multi-day plans), then everyone's plans today, the first three, and "See all …". Empty: "Nothing
 * planned today." and the next plan within 14 days; the block still shows when it has something.
 */
export function TodaysPlansCard({ plans, onOpen, onSeeAll }: TodaysPlansCardProps) {
  const count = plans.rows.length;
  const shown = plans.rows.slice(0, HOME_ROWS);
  return (
    <HomeCard
      title={p.title}
      icon="calendar"
      tone="honey"
      testID="home-plans"
      footer={<HomeCardFooter label={count > HOME_ROWS ? p.seeAllCount(count) : p.seeAll} onPress={() => onSeeAll(count)} />}
    >
      <MultiDayBlock groups={plans.multiDay} onOpen={(key) => onOpen(key, 'multi_day')} />
      {count === 0 ? (
        <HomeCardEmpty title={p.empty} next={plans.next} />
      ) : (
        <View role="list">
          {shown.map((item, i) => (
            <EventListRow key={item.key} event={item} size="home" last={i === shown.length - 1} onPress={() => onOpen(item.key, 'today')} />
          ))}
        </View>
      )}
    </HomeCard>
  );
}
