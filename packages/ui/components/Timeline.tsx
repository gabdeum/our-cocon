import { View } from 'react-native';
import { cn } from '../cn';
import { Text } from './Text';

export interface TimelineItem {
  /** "Today", "Day 25". */
  title: string;
  /** "Every feature, for everyone you invite." */
  line: string;
}

/**
 * A short numbered sequence on a white card (Timeline README; OC-Onboarding-Plan's free month,
 * spec 088): a 32 disc per row, the first `honey` (now), the others `surface-soft`, title 16/800 and
 * a 15/600 ink-muted line. Read as a list, the numbers being only decoration. `row` lays the steps
 * side by side, each disc above its text (OC-Onboarding-Wide-Plan, spec 089).
 */
export function Timeline({ items, label, row = false }: { items: TimelineItem[]; label: string; row?: boolean }) {
  return (
    <View role="list" aria-label={label} className={cn('rounded-xl bg-surface-card', row ? 'flex-row gap-18 p-18' : 'gap-12 p-16')}>
      {items.map((item, i) => (
        <View key={i} role="listitem" className={row ? 'min-w-0 flex-1 gap-8' : 'flex-row items-start gap-12'}>
          <View aria-hidden className={cn('h-[32px] w-[32px] items-center justify-center rounded-full', i === 0 ? 'bg-honey' : 'bg-surface-soft')}>
            <Text size={15} weight="900">
              {String(i + 1)}
            </Text>
          </View>
          <View className={row ? 'gap-2' : 'min-w-0 flex-1 gap-2'}>
            <Text size={16} weight="800">
              {item.title}
            </Text>
            <Text size={15} weight="600" color="ink-muted">
              {item.line}
            </Text>
          </View>
        </View>
      ))}
    </View>
  );
}
