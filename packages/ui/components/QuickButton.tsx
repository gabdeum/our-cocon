import { Pressable, View } from 'react-native';
import { cn, focusRing } from '../cn';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

export interface QuickButtonProps {
  icon: IconName;
  value: number;
  /** "plans", "to-dos", "to buy": after the number, on its baseline; drops under it when too long. */
  label: string;
  /** honey (plans), sage (to-dos), peach (to buy). */
  tone: 'honey' | 'sage' | 'peach';
  onPress: () => void;
  className?: string;
}

const fills = {
  honey: 'bg-honey active:bg-honey-pressed',
  sage: 'bg-sage active:bg-sage-pressed',
  peach: 'bg-peach active:opacity-80',
} as const;

/**
 * QuickButton README (OC-HomeV2, spec 096 FR-004): one of Home's three glance tiles. Radius 22,
 * padding 12, min 82 tall; a 22 icon, then the number (26/900, never cut) and the label (14/800,
 * wraps). The whole tile is a link.
 */
export function QuickButton({ icon, value, label, tone, onPress, className }: QuickButtonProps) {
  return (
    <Pressable role="link" aria-label={`${value} ${label}`} onPress={onPress} className={cn('min-h-[82px] gap-8 rounded-[22px] p-12', fills[tone], focusRing, className)}>
      <Icon name={icon} size={22} />
      <View aria-hidden className="min-w-0 flex-row flex-wrap items-baseline gap-x-[5px] gap-y-2">
        <Text size={26} weight="900" tabular fit="fixed" style={{ lineHeight: 32 }}>
          {String(value)}
        </Text>
        <Text size={14} weight="800" fit="wrap">
          {label}
        </Text>
      </View>
    </Pressable>
  );
}
