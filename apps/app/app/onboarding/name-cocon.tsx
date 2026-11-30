import { router } from 'expo-router';
import { OnboardingName } from '@cocon/schemas';
import { NameCocon } from '../../components/onboarding/NameCocon';
import { createDraft, familyFromCocon, useOnboardingFlow } from '../../components/onboarding/useOnboardingFlow';
import { useOnboardingStep } from '../../components/onboarding/useOnboardingStep';
import { firstName } from '../../lib/onboarding';

/** /onboarding/name-cocon: makes the family (spec 084 US1.2, FR-005), or renames it on the way back. */
export default function NameCoconRoute() {
  const { session, position, back } = useOnboardingFlow();
  const { state, api, tracker, refresh } = session;
  const complete = useOnboardingStep(tracker, 'create', 'name-cocon');
  if (state.status !== 'noFamily' && state.status !== 'ready') return null;
  const ready = state.status === 'ready' ? state : null;
  const displayName = ready?.me.display_name ?? createDraft.name ?? (state.status === 'noFamily' ? state.suggestedName : '');
  return (
    <NameCocon
      position={position('name-cocon')}
      initialFamily={ready ? familyFromCocon(ready.family.name) : ''}
      displayName={firstName(displayName)}
      onBack={() => back('/onboarding/about-you')}
      onSubmit={async (cocon, hasFamilyName) => {
        if (ready) {
          // Back on step 2 after the family was made: rename it, never a second family.
          if (cocon !== ready.family.name) {
            const renamed = await api.renameFamily(cocon);
            if (!renamed.ok) return false;
          }
          const saved = await api.setOnboardingStep('settings');
          if (!saved.ok) return false;
        } else {
          const name = OnboardingName.safeParse(displayName);
          // The name from About you was lost (a reload): ask for it again.
          if (!name.success) {
            router.replace('/onboarding/about-you');
            return true;
          }
          const made = await api.createFamily(cocon, name.data, createDraft.colour ?? undefined);
          if (!made.ok) return false;
          tracker.track('family_created', {});
          tracker.track('onboarding_family_created', { has_family_name: hasFamilyName });
        }
        complete();
        await refresh();
        router.push('/onboarding/settings');
        return true;
      }}
    />
  );
}
