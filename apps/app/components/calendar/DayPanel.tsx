import { View } from 'react-native';
import { Button, Text } from '@cocon/ui';
import { DayRows, DayRemindersToggle, useDayContent, type DayContentProps } from './DaySheet';

export interface DayPanelProps extends DayContentProps {
  onAdd: () => void;
}

/**
 * Spec 070 FR-003/FR-004 (OC-CalendarResponsive): from 600, Month's selected day stays open beside
 * or under the grid instead of a sheet: its title and count, the day sheet's rows, and "+ Add on Sun 25".
 */
export function DayPanel({ onAdd, ...p }: DayPanelProps) {
  const { sheet, placed } = useDayContent(p);
  return (
    <View role="region" aria-label={sheet.title} className="gap-12">
      <View className="flex-row items-center gap-12">
        <View className="min-w-0 flex-1">
          <Text role="heading" aria-level={2} size={22} weight="900">
            {sheet.title}
          </Text>
          <Text size={14} weight="700" color="ink-muted">
            {sheet.count}
          </Text>
        </View>
        <DayRemindersToggle {...p} />
      </View>
      <DayRows sheet={sheet} placed={placed} reminders={p.reminders} onOpenEvent={p.onOpenEvent} />
      <Button variant="dashed" label={sheet.addOn} aria-label={sheet.addLabel} onPress={onAdd} />
    </View>
  );
}
