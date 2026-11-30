import { View } from 'react-native';
import { cn } from '../cn';
import { Icon } from './Icon';
import { Text } from './Text';

export interface CheckinOutcomeProps {
  /** `done`: the sage disc with a check; `closed`: a soft disc with a speech bubble. */
  tone: 'done' | 'closed';
  /** The check's name for screen readers ("Done"). */
  iconLabel?: string;
  title?: string;
  body: string;
  /** The honey card: "+1 month free", and its date line once there is one. */
  reward?: { title: string; sub?: string };
  footnote?: string;
}

/**
 * CheckinOutcome README (spec 082, OC-CheckinDone): the end of a check-in, a centred column 18 apart.
 * A 96 disc, the 28/900 title, a 17/600 line (max 310), the honey reward card, a caption footnote.
 * The screen's "Back to home" sits in its footer. Also the "This check-in has closed" screen.
 */
export function CheckinOutcome({ tone, iconLabel, title, body, reward, footnote }: CheckinOutcomeProps) {
  return (
    <View className="items-center gap-18 pt-[64px]">
      <View role={iconLabel ? 'img' : undefined} aria-label={iconLabel} className={cn('h-[96px] w-[96px] items-center justify-center rounded-full', tone === 'done' ? 'bg-sage' : 'bg-surface-soft')}>
        <Icon name={tone === 'done' ? 'check' : 'chat'} size={44} color={tone === 'done' ? 'oliveDeep' : 'ink'} />
      </View>
      {title ? (
        <Text variant="displayLg" role="heading" aria-level={1} className="text-center">
          {title}
        </Text>
      ) : null}
      <Text variant="bodyLg" weight={title ? '600' : '700'} color={title ? 'ink-muted' : 'ink'} role={title ? undefined : 'heading'} aria-level={title ? undefined : 1} className="max-w-[310px] text-center">
        {body}
      </Text>
      {reward ? (
        <View className="mt-12 w-full flex-row items-center gap-14 rounded-[22px] bg-honey p-16">
          <View className="h-[48px] w-[48px] flex-none items-center justify-center rounded-full bg-surface-page">
            <Icon name="gift" size={24} color="ink" />
          </View>
          <View className="min-w-0 flex-1 gap-[2px]">
            <Text size={17} weight="900">
              {reward.title}
            </Text>
            {reward.sub ? (
              <Text size={15} weight="700">
                {reward.sub}
              </Text>
            ) : null}
          </View>
        </View>
      ) : null}
      {footnote ? (
        <Text variant="caption" weight="600" color="ink-muted" className="text-center">
          {footnote}
        </Text>
      ) : null}
    </View>
  );
}
