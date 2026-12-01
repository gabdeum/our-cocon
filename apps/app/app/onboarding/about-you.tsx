import { router } from 'expo-router';
import { AboutYou } from '../../components/onboarding/AboutYou';
import { createDraft, useOnboardingFlow } from '../../components/onboarding/useOnboardingFlow';
import { useOnboardingStep } from '../../components/onboarding/useOnboardingStep';
import { analyticsPath, firstName, savedName } from '../../lib/onboarding';
import { onboardingRun } from '../../components/onboarding/useOnboardingStep';

/** /onboarding/about-you: your name and colour (spec 084 FR-003, FR-004), on both paths. */
export default function AboutYouRoute() {
  const { session, kind, position, advance, back } = useOnboardingFlow();
  const { state, api, tracker, refresh } = session;
  const complete = useOnboardingStep(tracker, kind, 'about-you');
  if (state.status !== 'noFamily' && state.status !== 'ready') return null;
  const me = state.status === 'ready' ? state.me : null;
  const others =
    state.status === 'ready' ? state.members.filter((m) => m.id !== state.me.id).map((m) => ({ color: m.color, name: firstName(m.display_name) })) : [];
  return (
    <AboutYou
      kind={kind}
      position={position('about-you')}
      initialName={(me && savedName(me.display_name)) ?? createDraft.name ?? (state.status === 'noFamily' ? state.suggestedName : '')}
      initialColour={me?.color ?? createDraft.colour}
      others={others}
      // A joiner is already in the family: there's no going back to the code (spec 084).
      onBack={kind === 'create' ? () => back('/onboarding') : undefined}
      onSubmit={async (name, colour, meta) => {
        // Sent once the colour is saved (a retry after "colour taken" isn't a second choice).
        const chosen = () =>
          tracker.track('onboarding_color_chosen', {
          path: analyticsPath(kind, onboardingRun.fromLink),
          color: colour,
          was_preselected: meta.wasPreselected,
          free_count: meta.freeCount,
          });
        if (!me) {
          // Create path: the family is made on the next step, with these.
          createDraft.name = name;
          createDraft.colour = colour;
          chosen();
          complete();
          router.push('/onboarding/name-cocon');
          return 'ok';
        }
        if (name !== me.display_name) {
          const named = await api.setDisplayName(name);
          if (!named.ok) return 'failed';
        }
        if (colour !== me.color) {
          const coloured = await api.setMemberColor(me.id, colour);
          if (!coloured.ok) return coloured.error === 'color_taken' ? 'color_taken' : 'failed';
        }
        chosen();
        complete();
        if (kind === 'create') {
          await refresh();
          router.push('/onboarding/name-cocon');
          return 'ok';
        }
        return (await advance('about-you')) ? 'ok' : 'failed';
      }}
    />
  );
}
