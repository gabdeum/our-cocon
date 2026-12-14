import { View } from 'react-native';
import { cn } from '../cn';
import { Icon, type IconName } from './Icon';
import type { ColorName } from '../theme';
import { Text } from './Text';

export type IconTileTone = 'sage' | 'honey' | 'peach' | 'soft' | 'stone' | 'card';

const fills: Record<IconTileTone, string> = { sage: 'bg-sage', honey: 'bg-honey', peach: 'bg-peach', soft: 'bg-surface-soft', stone: 'bg-stone', card: 'bg-surface-card' };

/**
 * xs 32 (the Menu pane's rows from 960, spec 101), sm 36 (Menu's settings rows), md 40, lg 44 with a 24 px icon (AppTile), spec 029; xl a 72 circle
 * with a 34 px icon (the notifications ask sheet's bell, spec 046).
 */
const boxes = {
  xs: 'h-[32px] w-[32px]',
  sm: 'h-[36px] w-[36px]',
  md: 'h-[40px] w-[40px]',
  lg: 'h-[44px] w-[44px]',
  xl: 'h-[72px] w-[72px]',
} as const;
const corners = { xs: 'rounded-[12px]', sm: 'rounded-[12px]', md: 'rounded-[12px]', lg: 'rounded-[14px]', xl: 'rounded-full' } as const;
const iconSizes = { xs: 'sm', sm: 'sm', md: 'sm', lg: 'md', xl: 34 } as const;

export type IconTileProps = {
  tone?: IconTileTone;
  size?: keyof typeof boxes;
  /** A circle instead of the rounded square: the Founders' circle invite's 40 discs (spec 080). */
  round?: boolean;
  /** The icon's colour: ink, or olive-deep on a sage disc (spec 080). */
  iconColor?: ColorName;
  className?: string;
} & ({ icon: IconName; letters?: never } | { letters: string; icon?: never });

/**
 * A 40 px square with one ink icon, leading a card (IconTile README): a version (sage swap) or an
 * option (honey plus) on recipe settings (spec 017). Or an assistant's letters (16/900) on its row
 * in Settings › AI assistants (spec 025). Decorative: the card or row next to it is labelled.
 */
export function IconTile({ icon, letters, tone = 'sage', size = 'md', round = false, iconColor = 'ink', className }: IconTileProps) {
  return (
    <View aria-hidden className={cn('shrink-0 items-center justify-center', boxes[size], round ? 'rounded-full' : corners[size], fills[tone], className)}>
      {icon ? (
        <Icon name={icon} size={iconSizes[size]} color={iconColor} />
      ) : (
        <Text size={16} weight="900">
          {letters}
        </Text>
      )}
    </View>
  );
}
