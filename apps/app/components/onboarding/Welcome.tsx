import { useContext, useRef, useState } from 'react';
import { Pressable, View, type HostInstance } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { BottomSheet, Button, Dialog, Link, Logo, Text, WelcomeHero, cn, theme, useLayoutTier } from '@cocon/ui';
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
  /** Spec 092: someone signed in without a Cocon deletes their account, once they've confirmed. */
  onDeleteAccount: () => void;
}

/**
 * OC-Onboarding-Welcome (spec 084): wordmark and language pill, the hero, title and lead, then
 * "+ Create our Cocon", "Join my family's Cocon" and "Already have an account? Sign in", then "Delete my account"
 * (spec 092, not drawn). No progress bar.
 * From 600 the same in a centred 560 column; from 960 the picture fills the left half and the rest
 * sits on the right, title 40 (OC-Onboarding-Wide-Welcome, spec 089).
 */
export function Welcome({ languageName, language, onCreate, onJoin, onSignIn, onDeleteAccount }: WelcomeProps) {
  const pill = useRef<HostInstance>(null);
  const [choosing, setChoosing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const { tier } = useLayoutTier();
  // Outside a SafeAreaProvider (tests): no insets.
  const insets = useContext(SafeAreaInsetsContext) ?? NO_INSETS;

  const top = (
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
  );
  const words = (
    <View className="gap-12">
      {tier === 'expanded' ? (
        <Text size={40} weight="900" role="heading" aria-level={1}>
          {t.title}
        </Text>
      ) : (
        <Text variant="displayXl" role="heading" aria-level={1}>
          {t.title}
        </Text>
      )}
      <Text size={tier === 'compact' ? 16 : 17} weight="600" color="ink-muted">
        {t.lead}
      </Text>
    </View>
  );
  const actions = (
    <View className="gap-12">
      <Button label={t.create} variant="ink" icon="plus" block onPress={onCreate} />
      <Button label={t.join} variant="soft" icon="link" block onPress={onJoin} />
      <View className={cn('flex-row flex-wrap items-center gap-4', tier !== 'expanded' && 'justify-center')}>
        <Text size={15} weight="600" color="ink-muted">
          {t.haveAccount}
        </Text>
        <Link label={t.signIn} onPress={onSignIn} />
      </View>
      {/* Spec 092: App Review asks that an account can be deleted from the app, Cocon or not. */}
      <View className={cn('flex-row', tier !== 'expanded' && 'justify-center')}>
        <Link label={t.deleteAccount} tone="danger" onPress={() => setDeleting(true)} />
      </View>
    </View>
  );
  // Mounted only while open, as the app's other menus are (a closed Modal can linger on the web).
  const sheet = choosing ? (
    <BottomSheet visible kind="menu" anchorRef={pill} onClose={() => setChoosing(false)} title={strings.settings.language.title} closeLabel={strings.onboarding.settings.close}>
      <LanguageChoices
        {...language}
        onChoose={(setting) => {
          language.onChoose(setting);
          setChoosing(false);
        }}
      />
    </BottomSheet>
  ) : null;
  const confirmDelete = deleting ? (
    <Dialog
      visible
      icon="trash"
      title={strings.settings.account.deleteAccountTitle}
      body={t.deleteAccountBody}
      confirmLabel={strings.settings.account.deleteAccountConfirm}
      cancelLabel={strings.settings.account.keep}
      onConfirm={() => {
        setDeleting(false);
        onDeleteAccount();
      }}
      onCancel={() => setDeleting(false)}
    />
  ) : null;

  if (tier === 'expanded') {
    return (
      <View className="flex-1 flex-row gap-20 bg-surface-page p-20" style={{ paddingTop: insets.top + 20, paddingBottom: insets.bottom + 20 }}>
        <View className="min-w-0 flex-1">
          <WelcomeHero avatars={HERO} tall />
        </View>
        <View className="min-w-0 flex-1 py-28" style={{ paddingHorizontal: theme.layout.onboardingStepPad }}>
          {top}
          <View testID="welcome-column" className="w-full flex-1 justify-center gap-18">
            {words}
            <View className="mt-10">{actions}</View>
          </View>
        </View>
        {sheet}
        {confirmDelete}
      </View>
    );
  }
  const medium = tier === 'medium';
  return (
    <View className={cn('flex-1 items-center bg-surface-page', !medium && 'px-20')} style={medium ? { paddingHorizontal: theme.layout.onboardingEdge } : undefined}>
      <View
        className="w-full flex-1 justify-between gap-24"
        style={{ maxWidth: medium ? theme.layout.phoneMax : undefined, paddingTop: insets.top + (medium ? 64 : 16), paddingBottom: insets.bottom + (medium ? theme.layout.onboardingEdge : 28) }}
      >
        <View className="gap-24">
          {top}
          <WelcomeHero avatars={HERO} />
          {words}
        </View>
        {actions}
      </View>
      {sheet}
      {confirmDelete}
    </View>
  );
}
