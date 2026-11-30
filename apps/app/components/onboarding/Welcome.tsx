import { useContext, useRef, useState } from 'react';
import { Pressable, View, type HostInstance } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { BottomSheet, Button, Link, Logo, Text, WelcomeHero } from '@cocon/ui';
import { LanguageChoices, type LanguageSettingsProps } from '../settings/LanguageSettings';
import { strings } from '../../strings';

const NO_INSETS = { top: 0, bottom: 0, left: 0, right: 0 };
const t = strings.onboarding.welcome;

/** The hero's sample family (OC-Onboarding-Welcome): decoration, not people. */
const HERO = [
  { initial: 'E', color: 'rose' },
  { initial: 'G', color: 'honey' },
  { initial: 'J', color: 'sky' },
] as const;

export interface WelcomeProps {
  /** The app's language, written in itself ("English", "Français"). */
  languageName: string;
  /** Menu › Language's choices, in the menu under the pill (a popover pointing at it from 600). */
  language: Omit<LanguageSettingsProps, 'onBack'>;
  onCreate: () => void;
  onJoin: () => void;
  onSignIn: () => void;
}

/**
 * OC-Onboarding-Welcome (spec 084): wordmark and language pill, the hero, title and lead, then
 * "+ Create our Cocon", "Join my family's Cocon" and "Already have an account? Sign in". No progress bar.
 */
export function Welcome({ languageName, language, onCreate, onJoin, onSignIn }: WelcomeProps) {
  const pill = useRef<HostInstance>(null);
  const [choosing, setChoosing] = useState(false);
  // Outside a SafeAreaProvider (tests): no insets.
  const insets = useContext(SafeAreaInsetsContext) ?? NO_INSETS;
  return (
    <View className="flex-1 justify-between gap-24 bg-surface-page px-20" style={{ paddingTop: insets.top + 16, paddingBottom: insets.bottom + 28 }}>
      <View className="gap-24">
        <View className="flex-row items-center justify-between">
          <View className="flex-row items-center gap-8">
            <Logo size={28} />
            <Text size={18} weight="900">
              {t.brand}
            </Text>
          </View>
          <Pressable
            ref={pill}
            role="button"
            aria-label={t.language(languageName)}
            aria-haspopup
            aria-expanded={choosing}
            onPress={() => setChoosing(true)}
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
      {/* Mounted only while open, as the app's other menus are (a closed Modal can linger on the web). */}
      {choosing ? (
        <BottomSheet visible kind="menu" anchorRef={pill} onClose={() => setChoosing(false)} title={strings.settings.language.title} closeLabel={strings.onboarding.settings.close}>
          <LanguageChoices
            {...language}
            onChoose={(setting) => {
              language.onChoose(setting);
              setChoosing(false);
            }}
          />
        </BottomSheet>
      ) : null}
    </View>
  );
}
