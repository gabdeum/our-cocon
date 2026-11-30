import { useEffect } from 'react';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { JoinCode } from '../../components/onboarding/JoinCode';
import { useOnboardingFlow } from '../../components/onboarding/useOnboardingFlow';
import { onboardingRun, startOnboardingRun, useOnboardingStep } from '../../components/onboarding/useOnboardingStep';
import { firstName } from '../../lib/onboarding';
import { onboardingStep } from '../../lib/session';
import { OnboardingName } from '@cocon/schemas';
import { strings } from '../../strings';

const t = strings.onboarding.join;

/** /onboarding/join: the invite code or link (spec 084 US2, US3; spec 086). `?token=` comes from an invite link. */
export default function JoinRoute() {
  const { token } = useLocalSearchParams<{ token?: string }>();
  const { session, position, back } = useOnboardingFlow();
  const { state, api, tracker, refresh } = session;
  const complete = useOnboardingStep(tracker, 'join', 'join');
  // US3: opened from an invite link, Welcome skipped, so onboarding starts here.
  useEffect(() => {
    if (!token || onboardingRun.fromLink) return;
    startOnboardingRun(true);
    tracker.track('onboarding_started', { path: 'link' });
  }, [token, tracker]);
  const step = onboardingStep(state);
  // Already joined: carry on from where they are.
  if (step) return <Redirect href={`/onboarding/${step}` as never} />;
  if (state.status !== 'noFamily') return null;
  return (
    <JoinCode
      initialToken={token ?? null}
      position={position('join')}
      api={api}
      onBack={() => back('/onboarding')}
      onLookup={(result, via) => tracker.track('invite_lookup', { result, via })}
      onJoin={async (inviteToken, invite) => {
        // About you comes next; until then the account's name, else a placeholder (FR-004 checks the real one).
        const suggested = OnboardingName.safeParse(state.suggestedName);
        const joined = await api.acceptInvite(inviteToken, suggested.success ? suggested.data : t.newMember);
        if (!joined.ok) {
          if (joined.error === 'invite_expired') return t.expired(firstName(invite.inviter_name));
          return strings.onboarding.saveFailed;
        }
        tracker.track('invite_accepted', { days_since_sent: joined.data.days_since_sent });
        if (joined.data.days_since_added !== undefined) tracker.track('managed_member_linked', { days_since_added: joined.data.days_since_added });
        tracker.track('onboarding_joined', { via: onboardingRun.fromLink ? 'link' : 'code', as_managed_member: invite.member_name !== undefined });
        complete();
        await refresh();
        router.replace('/onboarding/about-you');
        return null;
      }}
    />
  );
}
