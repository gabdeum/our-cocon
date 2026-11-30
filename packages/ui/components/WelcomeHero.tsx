import { View } from 'react-native';
import { cn } from '../cn';
import { avatarFills, memberEdges, type MemberColor } from './Avatar';
import { Text } from './Text';

/**
 * The picture on onboarding's Welcome (WelcomeHero README, spec 084): a 200-tall `surface-soft` block,
 * radius 28, with a honey and a sage circle and three overlapping 58 avatars. Decoration only.
 */
export function WelcomeHero({ avatars, tall = false }: { avatars: readonly { initial: string; color: MemberColor }[]; tall?: boolean }) {
  return (
    <View aria-hidden className={cn('items-center justify-center overflow-hidden rounded-[28px] bg-surface-soft', tall ? 'flex-1' : 'h-[200px]')}>
      <View className="absolute -left-[24px] -top-[24px] h-[140px] w-[140px] rounded-pill bg-honey" />
      <View className="absolute -bottom-[32px] -right-[16px] h-[160px] w-[160px] rounded-pill bg-sage" />
      <View className="flex-row">
        {avatars.map((a, i) => (
          <View
            key={i}
            className={cn('h-[58px] w-[58px] items-center justify-center rounded-pill border-[3px] border-surface-soft', avatarFills[a.color], memberEdges[a.color], i > 0 && '-ml-[14px]')}
          >
            <Text size={22} weight="900">
              {a.initial}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}
