import { Pressable, View } from 'react-native';
import { cn, focusRing } from '../cn';
import { IconTile, type IconTileTone } from './IconTile';
import { Mark } from './ListRow';
import { Tag } from './Tag';
import { Text } from './Text';

export interface RadioCardProps {
  /** "Bacon lardons". */
  label: string;
  /** On the right, ink-muted: "200 g", "2 (300 g)". */
  value?: string;
  /** A line under the label, 13/600 ink-muted: "Takes about a minute" (onboarding's Assistant step, spec 087). */
  sub?: string;
  /**
   * A 44 letter tile before the label (an assistant's, as in Settings › AI assistants). The card is
   * then the larger choice card of OC-Onboarding-Assistant: radius 22, name 17/900, radio on the right.
   */
  tile?: { letters: string; tone: IconTileTone };
  /**
   * `lg`: the larger choice card of the onboarding steps without a tile (OC-Onboarding-Plan): radius
   * 22, label 17/900, radio on the right. A tile always makes it `lg`.
   */
  size?: 'md' | 'lg';
  /** A honey tag after the label, wrapping under it when narrow: "37 places left" (spec 088). */
  tag?: string;
  /**
   * Cards side by side (OC-Onboarding-Wide-Plan, spec 089): the tag on its own line under the label,
   * the radio level with the label, and the card as tall as its cell, so a row of cards lines up.
   */
  stacked?: boolean;
  selected: boolean;
  onPress: () => void;
}

/**
 * One choice of a single-choice list, on its own white card (RadioCard README; OC-ScaleIng's
 * "1. Which ingredient?"). Wrap the cards in a `role="radiogroup"` view with a label.
 */
export function RadioCard({ label, value, sub, tile, size = 'md', tag, stacked = false, selected, onPress }: RadioCardProps) {
  const big = tile !== undefined || size === 'lg';
  const name = (
    <Text size={big ? 17 : 16} weight={big ? '900' : selected ? '800' : '700'}>
      {label}
    </Text>
  );
  const title = stacked && tag ? (
    <View className="gap-8">
      {name}
      <Tag label={tag} tone="honey" />
    </View>
  ) : tag ? (
    <View className="flex-row flex-wrap items-center gap-8">
      {name}
      <Tag label={tag} tone="honey" />
    </View>
  ) : (
    name
  );
  return (
    <Pressable
      role="radio"
      aria-checked={selected}
      aria-label={[label, tag, value, sub].filter(Boolean).join(', ')}
      onPress={onPress}
      className={cn(
        'flex-row gap-12 border-2 bg-surface-card px-14 active:bg-surface-soft',
        stacked ? 'flex-1 items-start' : 'items-center',
        big ? 'min-h-[64px] rounded-xl py-10' : 'min-h-[52px] rounded-lg py-8',
        selected ? 'border-olive' : 'border-transparent',
        focusRing,
      )}
    >
      {tile ? <IconTile letters={tile.letters} tone={tile.tone} size="lg" /> : big ? null : <Mark kind="radio" checked={selected} />}
      {sub ? (
        <View className={cn('min-w-0 flex-1', tag ? 'gap-4' : 'gap-2')}>
          {title}
          <Text size={13} weight="600" color="ink-muted">
            {sub}
          </Text>
        </View>
      ) : (
        <View className="min-w-0 flex-1">{title}</View>
      )}
      {value ? (
        <Text size={16} weight="600" color="ink-muted">
          {value}
        </Text>
      ) : null}
      {big ? <Mark kind="radio" checked={selected} /> : null}
    </Pressable>
  );
}
