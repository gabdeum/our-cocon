import { useContext } from 'react';
import { View } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { AvatarStack, Button, Callout, Icon, Text, cn, theme, useLayoutTier } from '@cocon/ui';
import type { MemberColor } from '@cocon/schemas';
import type { FamilyStats } from '../../lib/join-done-stats';
import { strings } from '../../strings';

const NO_INSETS = { top: 0, bottom: 0, left: 0, right: 0 };
const t = strings.onboarding.done;

export interface JoinDoneProps {
  familyName: string;
  name: string;
  /** Everyone in the family, the new member last. */
  members: readonly { initial: string; color: MemberColor }[];
  /** First names of the others, for "Gabriel and Marie know you're here." */
  others: readonly string[];
  /** Null while loading or when they couldn't be read: the tiles are left out. */
  stats: FamilyStats | null;
  busy: boolean;
  onOpen: () => void;
}

/**
 * OC-Onboarding-JoinDone, "You're in" (spec 084 US2): no top bar; the family's avatars, a welcome,
 * three counts of what the family already shares, a tip, and "Open our Cocon".
 */
export function JoinDone({ familyName, name, members, others, stats, busy, onOpen }: JoinDoneProps) {
  // Outside a SafeAreaProvider (tests): no insets.
  const insets = useContext(SafeAreaInsetsContext) ?? NO_INSETS;
  const { tier } = useLayoutTier();
  // From 960 (spec 089 FR-004): no step panel; everything centred in a 620 column, title 40.
  const wide = tier === 'expanded';
  const medium = tier === 'medium';
  const tiles = stats
    ? ([
        { icon: 'recipes', value: stats.recipes, label: t.recipes },
        { icon: 'groceries', value: stats.toBuy, label: t.toBuy },
        { icon: 'calendar', value: stats.thisWeek, label: t.thisWeek },
      ] as const)
    : [];
  const button = <Button label={t.open} variant="ink" block busy={busy} busyLabel={strings.onboarding.saving} onPress={onOpen} />;
  return (
    <View
      className={cn('flex-1 items-center bg-surface-page', wide && 'justify-center', !wide && !medium && 'px-20')}
      style={wide ? { padding: theme.layout.onboardingEdge } : medium ? { paddingHorizontal: theme.layout.onboardingEdge } : undefined}
    >
      <View
        className={cn('w-full gap-24', !wide && 'flex-1 justify-between')}
        style={{
          maxWidth: wide ? theme.layout.onboardingForm : medium ? theme.layout.phoneMax : undefined,
          paddingTop: wide ? insets.top : insets.top + (medium ? 64 : 56),
          paddingBottom: insets.bottom + (wide ? 0 : medium ? theme.layout.onboardingEdge : 28),
        }}
      >
        <View className={cn('gap-24', wide && 'items-center')}>
          <AvatarStack members={[...members]} moreLabel={(n) => `+${n}`} label={strings.onboarding.join.names([...others, name])} />
          <View className={cn('gap-12', wide && 'items-center')}>
            {wide ? (
              <Text size={40} weight="900" align="center" role="heading" aria-level={1}>
                {t.title(familyName, name)}
              </Text>
            ) : (
              <Text variant="displayXl" role="heading" aria-level={1}>
                {t.title(familyName, name)}
              </Text>
            )}
            {others.length ? (
              <Text size={wide || medium ? 17 : 16} weight="600" color="ink-muted" align={wide ? 'center' : undefined}>
                {t.lead(strings.onboarding.join.names(others))}
              </Text>
            ) : null}
          </View>
          {tiles.length ? (
            <View className={cn('flex-row', wide ? 'w-full gap-12' : 'gap-10')}>
              {tiles.map((tile) => (
                <View key={tile.label} className={cn('flex-1 gap-6 rounded-xl bg-surface-card', wide ? 'p-18' : 'p-14')}>
                  <Icon name={tile.icon} size={24} color="olive" />
                  <Text variant="stat" tabular>
                    {String(tile.value)}
                  </Text>
                  <Text size={13} weight="700" color="ink-muted">
                    {tile.label}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}
          <View className={wide ? 'w-full' : undefined}>
            <Callout variant="tip" text={t.tip} />
          </View>
        </View>
        {wide ? (
          <View className="self-center" style={{ minWidth: theme.layout.onboardingButton }}>
            {button}
          </View>
        ) : (
          button
        )}
      </View>
    </View>
  );
}
