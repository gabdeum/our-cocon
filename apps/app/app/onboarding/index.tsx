import { Redirect, router } from 'expo-router';
import { Welcome } from '../../components/onboarding/Welcome';
import { onboardingRun } from '../../components/onboarding/useOnboardingStep';
import { useLanguage } from '../../lib/language';
import { onboardingStep, useSession } from '../../lib/session';
import { strings } from '../../strings';

/** /onboarding: Welcome (spec 084), for someone signed in without a family. */
export default function WelcomeRoute() {
  const { state, tracker, signOut } = useSession();
  const { language } = useLanguage();
  const step = onboardingStep(state);
  if (step) return <Redirect href={`/onboarding/${step}` as never} />;
  const start = (path: 'create' | 'join', to: '/onboarding/about-you' | '/onboarding/join') => {
    onboardingRun.startedAt = Date.now();
    onboardingRun.fromLink = false;
    tracker.track('onboarding_started', { path });
    router.push(to);
  };
  return (
    <Welcome
      languageName={strings.settings.language.names[language]}
      onLanguage={() => router.push('/settings/language')}
      onCreate={() => start('create', '/onboarding/about-you')}
      onJoin={() => start('join', '/onboarding/join')}
      // FR-009: someone who already has an account signed in with another one by mistake.
      onSignIn={() => void signOut()}
    />
  );
}
