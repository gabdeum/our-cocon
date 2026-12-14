import { Image, Pressable, View } from 'react-native';
import { cn, focusRing } from '../cn';
import { Text } from './Text';

/** The member palette (tokens `member-*`, spec 033), plus Everyone, Others and a member who left. */
export type MemberColor = 'honey' | 'rose' | 'sky' | 'mint' | 'lilac' | 'peach' | 'pistachio' | 'clay';
export type AvatarColor = MemberColor | 'everyone' | 'others' | 'removed';
export type AvatarSize = 'md' | 'lg' | 'xl' | 'sm' | 'pane' | 'profile' | 'header';

export const avatarFills: Record<AvatarColor, string> = {
  honey: 'bg-member-honey',
  rose: 'bg-member-rose',
  sky: 'bg-member-sky',
  mint: 'bg-member-mint',
  lilac: 'bg-member-lilac',
  peach: 'bg-member-peach',
  pistachio: 'bg-member-pistachio',
  clay: 'bg-member-clay',
  everyone: 'bg-member-everyone',
  // Light sand: its outline is EdgeRing, like every member color.
  others: 'bg-member-others',
  removed: 'bg-member-removed',
};

/** Each fill's outline (`member-*-edge`): 3:1 against white, for marks shown by color (spec 030 FR-007). */
export const memberEdges: Record<AvatarColor, string> = {
  honey: 'border-member-honey-edge',
  rose: 'border-member-rose-edge',
  sky: 'border-member-sky-edge',
  mint: 'border-member-mint-edge',
  lilac: 'border-member-lilac-edge',
  peach: 'border-member-peach-edge',
  pistachio: 'border-member-pistachio-edge',
  clay: 'border-member-clay-edge',
  everyone: 'border-member-everyone-edge',
  others: 'border-member-others-edge',
  removed: 'border-member-removed-edge',
};

/**
 * The 1 px outline inside a member-colored circle (spec 030 FR-007), drawn over the fill so a ring
 * around it (Avatar md's surface-page ring, a stack's shadow) stays as it is.
 */
export function EdgeRing({ color }: { color: AvatarColor }) {
  return <View aria-hidden pointerEvents="none" className={cn('absolute inset-0 rounded-full border', memberEdges[color])} />;
}

// bundle.css › Avatar: 36 with a 2 px surface-page ring · lg 40 · xl 48 · sm 32 · profile 52 · header 64, no ring.
const sizes: Record<AvatarSize, { box: string; px: number; font: number }> = {
  md: { box: 'h-[36px] w-[36px] border-2 border-surface-page', px: 36, font: 14 },
  lg: { box: 'h-[40px] w-[40px]', px: 40, font: 16 },
  xl: { box: 'h-[48px] w-[48px]', px: 48, font: 18 },
  sm: { box: 'h-[32px] w-[32px]', px: 32, font: 14 },
  // Spec 100 (OC-MenuSettings): the Menu's profile card (52) and Your account's header (64).
  profile: { box: 'h-[52px] w-[52px]', px: 52, font: 20 },
  // Spec 101: the profile card in the Menu pane beside a settings page (44).
  pane: { box: 'h-[44px] w-[44px]', px: 44, font: 18 },
  header: { box: 'h-[64px] w-[64px]', px: 64, font: 26 },
};

export interface AvatarProps {
  /** One letter, or two when two members share it ("Ev", "El"). */
  initial: string;
  color: AvatarColor;
  size?: AvatarSize;
  /** The member's photo, shown at the same size when they've uploaded one. */
  photoUri?: string;
  className?: string;
}

/** A family member's initial in their member color. */
export function Avatar({ initial, color, size = 'md', photoUri, className }: AvatarProps) {
  const s = sizes[size];
  return (
    <View aria-hidden className={cn('items-center justify-center overflow-hidden rounded-full', s.box, avatarFills[color], className)}>
      {photoUri ? (
        <Image source={{ uri: photoUri }} style={{ width: s.px, height: s.px }} />
      ) : (
        <>
          <Text size={s.font} weight="900">
            {initial}
          </Text>
          <EdgeRing color={color} />
        </>
      )}
    </View>
  );
}

export interface AvatarStackProps {
  /** Most recent first. */
  members: { initial: string; color: AvatarColor }[];
  /** "+N" when more than 4 (copy from the caller, e.g. `(n) => \`+${n}\``). */
  moreLabel: (n: number) => string;
  /** Screen-reader summary, e.g. "Gabriel, Alex and Mia". */
  label: string;
  /** Makes the stack a link (Home's → Settings › Family). */
  onPress?: () => void;
}

/** Stacked avatars, overlapping by 10, up to 4 then "+N". */
export function AvatarStack({ members, moreLabel, label, onPress }: AvatarStackProps) {
  const shown = members.slice(0, 4);
  const more = members.length - shown.length;
  const avatars = (
    <View role={onPress ? undefined : 'img'} aria-label={onPress ? undefined : label} className="flex-row">
      {shown.map((m, i) => (
        <Avatar key={i} initial={m.initial} color={m.color} className={i > 0 ? '-ml-10' : undefined} />
      ))}
      {more > 0 ? (
        <View aria-hidden className="-ml-10 h-[36px] w-[36px] items-center justify-center rounded-full border-2 border-surface-page bg-surface-soft">
          <Text size={13} weight="900">
            {moreLabel(more)}
          </Text>
        </View>
      ) : null}
    </View>
  );
  if (!onPress) return avatars;
  return (
    <Pressable role="link" aria-label={label} onPress={onPress} className={cn('min-h-touch-min justify-center', focusRing)}>
      {avatars}
    </Pressable>
  );
}
