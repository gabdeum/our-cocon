import { useContext } from 'react';
import { Pressable, View } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { Button, Icon, Link, Text, WelcomeHero } from '@cocon/ui';
import { strings } from '../../strings';

const NO_INSETS = { top: 0, bottom: 0, left: 0, right: 0 };
const t = strings.onboarding.welcome;

/** The hero's sample family (OC-Onboarding-Welcome): decoration, not people. */
const HERO = [
  { initial: 'M', color: 'rose' },
  { initial: 'G', color: 'honey' },
  { initial: 'J', color: 'sky' },
] as const;

export interface WelcomeProps {
  /** The app's language, written in itself ("English", "Français"). */
  languageName: string;
  onLanguage: () => void;
  onCreate: () => void;
  onJoin: () => void;
  onSignIn: () => void;
}

/**
 * OC-Onboarding-Welcome (spec 084): wordmark and language pill, the hero, title and lead, then
 * "+ Create our Cocon", "Join my family's Cocon" and "Already have an account? Sign in". No progress bar.
 */
export function Welcome({ languageName, onLanguage, onCreate, onJoin, onSignIn }: WelcomeProps) {
  // Outside a SafeAreaProvider (tests): no insets.
  const insets = useContext(SafeAreaInsetsContext) ?? NO_INSETS;
  return (
    <View className="flex-1 justify-between gap-24 bg-surface-page px-20" style={{ paddingTop: insets.top + 16, paddingBottom: insets.bottom + 28 }}>
      <View className="gap-24">
        <View className="flex-row items-center justify-between">
          <View className="flex-row items-center gap-8">
            <Icon name="home" size={28} color="olive" />
            <Text size={18} weight="900">
              {t.brand}
            </Text>
          </View>
          <Pressable
            role="button"
            aria-label={t.language(languageName)}
            onPress={onLanguage}
            className="h-control-md justify-center rounded-pill bg-surface-soft px-16 active:bg-surface-soft-pressed"
          >
            <Text size={15} weight="800">
              {languageName}
            </Text>
          </Pressable>
        </View>
        <WelcomeHero avatars={HERO} />
        <View className="gap-12">
          <Text variant="displayXl" role="heading" aria-level={1}>
            {t.title}
          </Text>
          <Text size={16} weight="600" color="ink-muted">
            {t.lead}
          </Text>
        </View>
      </View>
      <View className="gap-12">
        <Button label={t.create} variant="ink" icon="plus" block onPress={onCreate} />
        <Button label={t.join} variant="soft" icon="link" block onPress={onJoin} />
        <View className="flex-row flex-wrap items-center justify-center gap-4">
          <Text size={15} weight="600" color="ink-muted">
            {t.haveAccount}
          </Text>
          <Link label={t.signIn} onPress={onSignIn} />
        </View>
      </View>
    </View>
  );
}
