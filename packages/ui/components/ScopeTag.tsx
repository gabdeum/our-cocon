import { View } from 'react-native';
import { Icon } from './Icon';
import { Text } from './Text';

export type Scope = 'you' | 'family';

// design/ui/OC-MenuSettings.md: sage + olive-deep with a person for "Just for you", honey + ink with people for "Whole family".
const scopes = {
  you: { fill: 'bg-sage', text: 'olive-deep', icon: 'person', iconColor: 'oliveDeep' },
  family: { fill: 'bg-honey', text: 'ink', icon: 'people', iconColor: 'ink' },
} as const;

/**
 * Who a settings page changes (ScopeTag README, spec 100 FR-002): under the page's title, never
 * tappable. Screen readers hear it with the title ("Notifications, just for you": the TopBar's
 * `titleLabel`), so the pill itself is hidden from them.
 */
export function ScopeTag({ scope, label }: { scope: Scope; label: string }) {
  const s = scopes[scope];
  return (
    <View aria-hidden testID={`scope-${scope}`} className={`self-start flex-row items-center gap-6 rounded-pill px-12 py-6 ${s.fill}`} style={{ flexShrink: 0 }}>
      <Icon name={s.icon} size={16} color={s.iconColor} />
      <Text size={13} weight="800" color={s.text} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}
