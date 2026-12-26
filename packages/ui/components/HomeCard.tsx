import type { ReactNode } from 'react';
import { Pressable, View, type ViewProps } from 'react-native';
import { cn, focusRing } from '../cn';
import { Icon, type IconName } from './Icon';
import { IconTile, type IconTileTone } from './IconTile';
import { Text } from './Text';

export interface HomeCardProps {
  /** "Today's plans", "My to-dos", "Latest activity": the title, and the region's name. */
  title: string;
  icon: IconName;
  /** The icon tile: honey (plans), sage (to-dos), stone (activity). */
  tone: Extract<IconTileTone, 'honey' | 'sage' | 'stone'>;
  children: ReactNode;
  /** The "See all …" row (HomeCardFooter). */
  footer?: ReactNode;
  testID?: string;
}

/** HomeCard README: the white card itself (radius 26, 16 at the sides), without a header where the title is above it (the calendar's day sheet). */
export function HomeCardSurface({ className, children, ...view }: ViewProps) {
  return (
    <View {...view} className={cn('rounded-[26px] bg-surface-card px-16', className)}>
      {children}
    </View>
  );
}

/**
 * HomeCard README (OC-HomeV2, spec 096 FR-002): Home's white card, radius 26, padding 14 16 2. Its
 * header is a 36 icon tile and the title (20/900, one line), nothing else.
 */
export function HomeCard({ title, icon, tone, children, footer, testID }: HomeCardProps) {
  return (
    <HomeCardSurface role="region" aria-label={title} testID={testID} className="pb-2 pt-14">
      <View className="flex-row items-center gap-10 pb-8">
        <IconTile icon={icon} tone={tone} size="sm" />
        <Text role="heading" aria-level={2} size={20} weight="900" fit="oneLine">
          {title}
        </Text>
      </View>
      {children}
      {footer}
    </HomeCardSurface>
  );
}

/** HomeCard README › Footer: "See all {n} plans today" and a chevron, 48 tall, a divider above. */
export function HomeCardFooter({ label, onPress, accessibilityLabel }: { label: string; onPress: () => void; accessibilityLabel?: string }) {
  return (
    <Pressable
      role="link"
      aria-label={accessibilityLabel ?? label}
      onPress={onPress}
      className={cn('mt-2 min-h-[48px] flex-row items-center justify-between gap-8 border-t-[1.5px] border-line active:bg-surface-card-pressed', focusRing)}
    >
      <Text size={15} weight="800" fit="oneLine">
        {label}
      </Text>
      <Icon name="chevron-right" size={18} />
    </Pressable>
  );
}

/** HomeCard README › Empty: "Nothing planned today." (16/800) and an optional "Next up: …" (14/700 ink-muted); both wrap. */
export function HomeCardEmpty({ title, next }: { title: string; next?: string | null }) {
  return (
    <View className="gap-2 pb-12 pt-6">
      <Text size={16} weight="800" fit="wrap">
        {title}
      </Text>
      {next ? (
        <Text size={14} weight="700" color="ink-muted" fit="wrap">
          {next}
        </Text>
      ) : null}
    </View>
  );
}
