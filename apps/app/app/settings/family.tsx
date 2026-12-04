import { useMemo } from 'react';
import { router, type Href } from 'expo-router';
import { FamilyPage } from '../../components/settings/FamilySettings';
import { useOnline } from '../../lib/online';
import { usePlan } from '../../lib/plan';
import { mySubscription } from '../../lib/plan-words';
import { createStore } from '../../lib/store';
import { useSession } from '../../lib/session';

/** /settings/family (spec 029, OC-SettingsFamily): members, my color and my account, pushed from the Menu. */
export default function FamilyRoute() {
  const { state, api, client, tracker, refresh, signOut } = useSession();
  const online = useOnline();
  const plan = usePlan();
  const store = useMemo(() => createStore(client), [client]);
  // Spec 095 FR-017: someone paying for the family hears their subscription won't stop by itself
  // (on the iPhone, where Apple's subscription page opens).
  const paying = mySubscription(plan.data) !== null;
  if (state.status !== 'ready') return null;
  return (
    <FamilyPage
      me={state.me}
      family={state.family}
      members={state.members}
      api={api}
      tracker={tracker}
      onChanged={refresh}
      onSignOut={signOut}
      readOnly={!online}
      onManageSubscription={paying && store.available ? () => void store.manage() : undefined}
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/menu' as Href))}
    />
  );
}
