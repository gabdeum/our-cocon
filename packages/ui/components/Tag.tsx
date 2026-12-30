import { Pressable, View } from 'react-native';
import { cn, focusRing } from '../cn';
import { Icon, type IconName } from './Icon';
import { Text, type TextColor, type Weight } from './Text';

export type TagTone = 'sage' | 'warn' | 'honey' | 'white' | 'soft' | 'ink';

// bundle.css › Tag
const tags: Record<TagTone, { fill: string; text: TextColor; weight: Weight }> = {
  sage: { fill: 'bg-sage', text: 'olive-deep', weight: '800' },
  warn: { fill: 'bg-warn-soft', text: 'warn', weight: '800' },
  honey: { fill: 'bg-honey', text: 'ink', weight: '900' },
  white: { fill: 'bg-surface-card', text: 'ink', weight: '800' },
  soft: { fill: 'bg-surface-soft', text: 'ink', weight: '800' },
  // Spec 107: a gift that's "Taken" (OC-Lists.md › Gifts).
  ink: { fill: 'bg-ink', text: 'on-ink', weight: '900' },
};

/**
 * Small non-interactive label (Tag README): "Variant", "To buy", "+1", "Latest recipe", a step's
 * "Tip". `md` is the calendar's list tag (13/900, padding 5 10): "Now", "Birthday" (OC-CalAgenda).
 */
export function Tag({ label, tone = 'sage', size = 'sm', className }: { label: string; tone?: TagTone; size?: 'sm' | 'md'; className?: string }) {
  const t = tags[tone];
  const md = size === 'md';
  return (
    // A badge never shrinks or cuts (spec 096 FR-016).
    <View className={cn('self-start flex-row items-center rounded-pill px-10', md ? 'py-[5px]' : 'py-4', t.fill, className)} style={{ flexShrink: 0 }}>
      <Text {...(md ? { size: 13, weight: '900' as const } : { variant: 'tag' as const, weight: t.weight })} color={t.text} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

export type MetaTone = 'soft' | 'white' | 'sage' | 'warn';

const metas: Record<MetaTone, string> = {
  soft: 'bg-surface-soft',
  white: 'bg-surface-card',
  sage: 'bg-sage',
  warn: 'bg-warn-soft',
};

/**
 * Meta chip (Tag README › oc-meta): "1 h 10", "Best Oct – Mar", "2 to buy". An `icon` (15, gap 6)
 * says what it is: the book before a recipe's Source (spec 051), which `accessibilityLabel` reads
 * in full ("Source: La Cuisine de Mamie, page 48").
 */
export function Meta({ label, tone = 'soft', icon, accessibilityLabel, className }: { label: string; tone?: MetaTone; icon?: IconName; accessibilityLabel?: string; className?: string }) {
  return (
    <View
      aria-label={accessibilityLabel}
      role={accessibilityLabel ? 'img' : undefined}
      className={cn('self-start flex-row items-center gap-6 rounded-pill px-12 py-6', metas[tone], className)}
    >
      {icon ? <Icon name={icon} size={15} color="ink" /> : null}
      <Text size={14} weight={tone === 'warn' ? '800' : '700'} color={tone === 'warn' ? 'warn' : 'ink'}>
        {label}
      </Text>
    </View>
  );
}

/**
 * Meta chip that opens a sheet (Tag README › Meta button; OC-RecipeInLists, spec 114): white with a
 * line border, an icon, the label 14/800 and a right arrow. 31 tall, 44 to the finger.
 */
export function MetaButton({ label, icon, accessibilityLabel, onPress, disabled }: { label: string; icon: IconName; accessibilityLabel?: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      role="button"
      aria-haspopup="dialog"
      aria-label={accessibilityLabel}
      hitSlop={7}
      onPress={onPress}
      disabled={disabled}
      aria-disabled={disabled || undefined}
      className={cn('min-h-[31px] max-w-full flex-row items-center gap-6 self-start rounded-pill border-2 border-line bg-surface-card py-4 pl-12 pr-10 active:bg-surface-card-pressed', disabled && 'opacity-dimmed', focusRing)}
    >
      <Icon name={icon} size={15} color="ink" />
      <Text size={14} weight="800" numberOfLines={1} className="min-w-0 shrink">
        {label}
      </Text>
      <Icon name="chevron-right" size={15} color="ink" />
    </Pressable>
  );
}
