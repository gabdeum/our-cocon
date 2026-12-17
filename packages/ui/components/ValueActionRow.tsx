import { Pressable, View } from 'react-native';
import { cn, focusRing } from '../cn';
import { Button } from './Button';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

export interface ValueActionRowProps {
  /** "Venmo", "Delivery address", "Phone": 13/800 ink-muted. */
  label: string;
  /** "@gabriel-and-eva", or the address on its lines. */
  value: string;
  /** "Open · $32" (olive), "Open" (olive) or "Copy" / "Copied" (soft, sage once copied). */
  action: { label: string; accessibilityLabel?: string; tone: 'olive' | 'soft' | 'done'; onPress: () => void };
  /** A 1.5 px divider above (every row in a card but the first). */
  divided?: boolean;
}

/**
 * A value with one action (ValueActionRow README; OC-GiftGive, spec 108): a way to chip in with
 * Open or Copy, a delivery detail with Copy. Rows sit in a white card (radius 22, padding 0 16).
 */
export function ValueActionRow({ label, value, action, divided }: ValueActionRowProps) {
  return (
    <View className={cn('min-h-[60px] flex-row items-center gap-10 py-12', divided && 'border-t-[1.5px] border-line')}>
      <View className="min-w-0 flex-1 gap-2">
        <Text size={13} weight="800" color="ink-muted">
          {label}
        </Text>
        <Text size={16} weight="800" selectable>
          {value}
        </Text>
      </View>
      <Button
        label={action.label}
        aria-label={action.accessibilityLabel}
        size="compact"
        variant={action.tone === 'olive' ? 'olive' : action.tone === 'done' ? 'honey' : 'soft'}
        icon={action.tone === 'done' ? 'check' : undefined}
        onPress={action.onPress}
      />
    </View>
  );
}

export interface DisclosureRowProps {
  /** "Delivery address & phone". */
  label: string;
  icon: IconName;
  expanded: boolean;
  onPress: () => void;
}

/**
 * The header row of a card that opens to more rows (ValueActionRow README; OC-GiftGive's "Delivery
 * address & phone"): 56 tall, olive icon 22, label 16/800, a chevron that turns when open.
 */
export function DisclosureRow({ label, icon, expanded, onPress }: DisclosureRowProps) {
  return (
    <Pressable role="button" aria-expanded={expanded} onPress={onPress} className={cn('min-h-[56px] flex-row items-center gap-12 active:opacity-pressed', focusRing)}>
      <Icon name={icon} size={22} color="olive" />
      <Text size={16} weight="800" className="min-w-0 flex-1">
        {label}
      </Text>
      <Icon name={expanded ? 'chevron-up' : 'chevron-down'} size={18} color="inkFaint" />
    </Pressable>
  );
}
