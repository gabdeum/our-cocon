import { Pressable, View } from 'react-native';
import { cn, focusRing } from '../cn';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

export interface MultiDayItem {
  key: string;
  /** "Biarritz trip", "Grandma’s birthday". */
  name: string;
  /** " · day 2 of 3 · Everyone", " · until Jan 4 · James": cut first when the line is too long. */
  detail: string;
  /** For screen readers: the whole line. */
  label: string;
}

export interface MultiDayGroup {
  type: 'trip' | 'birthday' | 'other';
  /** "Trips", "Birthdays", "Several days": the icon's name for screen readers. */
  label: string;
  items: readonly MultiDayItem[];
}

const icons: Record<MultiDayGroup['type'], IconName> = { trip: 'plane', birthday: 'candle', other: 'calendar' };

/**
 * MultiDayBlock README (OC-HomePlansCard, spec 096 FR-005): the beige block above Today's plans,
 * one line per type (trips, birthdays, other multi-day plans) with its 16 icon, items stacked.
 * Each item is one line: the name (14/800) and its detail (14/700), the detail cut first.
 */
export function MultiDayBlock({ groups, onOpen }: { groups: readonly MultiDayGroup[]; onOpen: (key: string) => void }) {
  const shown = groups.filter((g) => g.items.length > 0);
  if (shown.length === 0) return null;
  return (
    <View role="list" className="mb-6 gap-6 rounded-[12px] bg-surface-soft px-10 py-8">
      {shown.map((group) => (
        <View key={group.type} className="flex-row items-start gap-8">
          <View role="img" aria-label={group.label} className="h-[22px] justify-center">
            <Icon name={icons[group.type]} size={16} color="peachInk" />
          </View>
          <View className="min-w-0 flex-1 gap-4">
            {group.items.map((item) => (
              <Pressable
                key={item.key}
                role="link"
                aria-label={item.label}
                onPress={() => onOpen(item.key)}
                // 22 tall so the block stays compact; the target still reaches 44.
                hitSlop={{ top: 11, bottom: 11 }}
                className={cn('min-h-[22px] flex-row items-center rounded-[6px] active:bg-surface-soft-pressed', focusRing)}
              >
                <Text size={14} weight="800" numberOfLines={1} style={{ flexShrink: 0, maxWidth: '70%' }}>
                  {item.name}
                </Text>
                <Text size={14} weight="700" color="ink-muted" fit="oneLine">
                  {item.detail}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}
