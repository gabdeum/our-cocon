import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { JoinDone } from '../../components/onboarding/JoinDone';
import { useOnboardingFlow } from '../../components/onboarding/useOnboardingFlow';
import { useOnboardingStep } from '../../components/onboarding/useOnboardingStep';
import { useCalendarDisplay } from '../../lib/calendar-prefs';
import { deviceTimeZone } from '../../lib/clock';
import { loadFamilyStats } from '../../lib/join-done-stats';
import { firstName } from '../../lib/onboarding';

/** /onboarding/join-done: "You're in" (spec 084 US2), the end of the join path. */
export default function JoinDoneRoute() {
  const { session, finish } = useOnboardingFlow();
  const { state, client, tracker } = session;
  const complete = useOnboardingStep(tracker, 'join', 'join-done');
  const { prefs } = useCalendarDisplay();
  const [busy, setBusy] = useState(false);
  const familyId = state.status === 'ready' ? state.family.id : null;
  const stats = useQuery({
    queryKey: ['onboarding-stats', familyId],
    queryFn: () => loadFamilyStats(client, deviceTimeZone(), prefs.weekStartsOn),
    enabled: familyId !== null,
  });
  if (state.status !== 'ready') return null;
  const others = state.members.filter((m) => m.id !== state.me.id);
  return (
    <JoinDone
      familyName={state.family.name}
      name={firstName(state.me.display_name)}
      members={[...others, state.me].map((m) => ({ initial: m.display_name.slice(0, 1).toUpperCase(), color: m.color }))}
      others={others.map((m) => firstName(m.display_name))}
      stats={stats.data ?? null}
      busy={busy}
      onOpen={async () => {
        setBusy(true);
        complete();
        if (!(await finish())) setBusy(false);
      }}
    />
  );
}
