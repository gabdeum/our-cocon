import { useContext } from 'react';
import { View } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { AvatarStack, Button, Callout, Icon, Text } from '@cocon/ui';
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
  const tiles = stats
    ? ([
        { icon: 'recipes', value: stats.recipes, label: t.recipes },
        { icon: 'groceries', value: stats.toBuy, label: t.toBuy },
        { icon: 'calendar', value: stats.thisWeek, label: t.thisWeek },
      ] as const)
    : [];
  return (
    <View className="flex-1 justify-between gap-24 bg-surface-page px-20" style={{ paddingTop: insets.top + 56, paddingBottom: insets.bottom + 28 }}>
      <View className="gap-24">
        <AvatarStack members={[...members]} moreLabel={(n) => `+${n}`} label={strings.onboarding.join.names([...others, name])} />
        <View className="gap-12">
          <Text variant="displayXl" role="heading" aria-level={1}>
            {t.title(familyName, name)}
          </Text>
          {others.length ? (
            <Text size={16} weight="600" color="ink-muted">
              {t.lead(strings.onboarding.join.names(others))}
            </Text>
          ) : null}
        </View>
        {tiles.length ? (
          <View className="flex-row gap-10">
            {tiles.map((tile) => (
              <View key={tile.label} className="flex-1 gap-6 rounded-xl bg-surface-card p-14">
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
        <Callout variant="tip" text={t.tip} />
      </View>
      <Button label={t.open} variant="ink" block busy={busy} busyLabel={strings.onboarding.saving} onPress={onOpen} />
    </View>
  );
}
