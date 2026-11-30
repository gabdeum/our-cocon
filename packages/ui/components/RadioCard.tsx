import { Pressable, View } from 'react-native';
import { cn, focusRing } from '../cn';
import { IconTile, type IconTileTone } from './IconTile';
import { Mark } from './ListRow';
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
  selected: boolean;
  onPress: () => void;
}

/**
 * One choice of a single-choice list, on its own white card (RadioCard README; OC-ScaleIng's
 * "1. Which ingredient?"). Wrap the cards in a `role="radiogroup"` view with a label.
 */
export function RadioCard({ label, value, sub, tile, selected, onPress }: RadioCardProps) {
  const big = tile !== undefined;
  const title = (
    <Text size={big ? 17 : 16} weight={big ? '900' : selected ? '800' : '700'}>
      {label}
    </Text>
  );
  return (
    <Pressable
      role="radio"
      aria-checked={selected}
      aria-label={[label, value, sub].filter(Boolean).join(', ')}
      onPress={onPress}
      className={cn(
        'flex-row items-center gap-12 border-2 bg-surface-card px-14 active:bg-surface-soft',
        big ? 'min-h-[64px] rounded-xl py-10' : 'min-h-[52px] rounded-lg py-8',
        selected ? 'border-olive' : 'border-transparent',
        focusRing,
      )}
    >
      {big ? <IconTile letters={tile.letters} tone={tile.tone} size="lg" /> : <Mark kind="radio" checked={selected} />}
      {sub ? (
        <View className="min-w-0 flex-1 gap-2">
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
