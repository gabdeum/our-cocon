import { View } from 'react-native';
import { cn } from '../cn';
import { avatarFills, memberEdges, type MemberColor } from './Avatar';
import { Text } from './Text';

/**
 * The picture on onboarding's Welcome (WelcomeHero README, spec 084): a 200-tall `surface-soft` block,
 * radius 28, with a honey and a sage circle and three overlapping 58 avatars. Decoration only.
 * `tall` fills its column, with larger circles and 104 avatars (OC-Onboarding-Wide-Welcome, spec 089).
 */
export function WelcomeHero({ avatars, tall = false }: { avatars: readonly { initial: string; color: MemberColor }[]; tall?: boolean }) {
  return (
    <View aria-hidden className={cn('items-center justify-center overflow-hidden rounded-[28px] bg-surface-soft', tall ? 'flex-1' : 'h-[200px]')}>
      <View className={cn('absolute rounded-pill bg-honey', tall ? 'left-[64px] top-[96px] h-[300px] w-[300px]' : '-left-[24px] -top-[24px] h-[140px] w-[140px]')} />
      <View className={cn('absolute rounded-pill bg-sage', tall ? 'bottom-[72px] right-[56px] h-[220px] w-[220px]' : '-bottom-[32px] -right-[16px] h-[160px] w-[160px]')} />
      <View className="flex-row">
        {avatars.map((a, i) => (
          <View
            key={i}
            className={cn(
              'items-center justify-center rounded-pill',
              tall ? 'h-[104px] w-[104px] border-[6px] border-surface-page' : 'h-[58px] w-[58px] border-[3px] border-surface-soft',
              avatarFills[a.color],
              memberEdges[a.color],
              i > 0 && (tall ? '-ml-[24px]' : '-ml-[14px]'),
            )}
          >
            <Text size={tall ? 38 : 22} weight="900">
              {a.initial}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}
