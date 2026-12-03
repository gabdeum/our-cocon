import { Redirect, router } from 'expo-router';
import { Welcome } from '../../components/onboarding/Welcome';
import { startOnboardingRun } from '../../components/onboarding/useOnboardingStep';
import { useLanguage } from '../../lib/language';
import { useToast } from '../../lib/toast';
import { onboardingStep, useSession } from '../../lib/session';
import { strings } from '../../strings';

/** /onboarding: Welcome (spec 084), for someone signed in without a family. */
export default function WelcomeRoute() {
  const { state, api, tracker, signOut } = useSession();
  const toast = useToast();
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
      language={{ setting, deviceLanguage, onChoose: choose }}
      onCreate={() => start('create', '/onboarding/about-you')}
      onJoin={() => start('join', '/onboarding/join')}
      // FR-009: someone who already has an account signed in with another one by mistake.
      onSignIn={() => void signOut()}
      // Spec 092: without a Cocon there's nothing to hand over or delete with the account.
      onDeleteAccount={() =>
        void (async () => {
          const result = await api.deleteMyAccount();
          if (!result.ok) return toast.show({ text: strings.settings.account.failed, tone: 'warn' });
          tracker.track('account_deleted', { was_owner: false, family_deleted: false });
          await signOut();
        })()
      }
    />
  );
}
