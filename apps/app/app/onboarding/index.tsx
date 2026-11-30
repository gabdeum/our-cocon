import { Redirect, router } from 'expo-router';
import { Welcome } from '../../components/onboarding/Welcome';
import { startOnboardingRun } from '../../components/onboarding/useOnboardingStep';
import { useLanguage } from '../../lib/language';
import { languageOptions } from '../../components/settings/LanguageSettings';
import { onboardingStep, useSession } from '../../lib/session';
import { strings } from '../../strings';

/** /onboarding: Welcome (spec 084), for someone signed in without a family. */
export default function WelcomeRoute() {
  const { state, tracker, signOut } = useSession();
  const { setting, language, deviceLanguage, choose } = useLanguage();
  const step = onboardingStep(state);
  if (step) return <Redirect href={`/onboarding/${step}` as never} />;
  const start = (path: 'create' | 'join', to: '/onboarding/about-you' | '/onboarding/join') => {
    startOnboardingRun(false);
    tracker.track('onboarding_started', { path });
    router.push(to);
  };
  return (
    <Welcome
      languageName={strings.settings.language.names[language]}
      languages={languageOptions(setting, deviceLanguage).map((o) => ({ label: o.label, selected: o.selected, onPress: () => choose(o.key) }))}
      onCreate={() => start('create', '/onboarding/about-you')}
      onJoin={() => start('join', '/onboarding/join')}
      // FR-009: someone who already has an account signed in with another one by mistake.
      onSignIn={() => void signOut()}
    />
  );
}
