import { useMemo } from 'react';
import { router, type Href } from 'expo-router';
import { AccountPage } from '../../components/settings/AccountSettings';
import { useOnline } from '../../lib/online';
import { usePlan } from '../../lib/plan';
import { mySubscription } from '../../lib/plan-words';
import { createStore } from '../../lib/store';
import { useSession } from '../../lib/session';

/** /settings/account (spec 100 FR-003, OC-SettingsAccount): my name, my color and my account, pushed from the Menu. */
export default function AccountRoute() {
  const { state, api, client, tracker, refresh, signOut } = useSession();
  const online = useOnline();
  const plan = usePlan();
  const store = useMemo(() => createStore(client), [client]);
  // Spec 095 FR-017: someone paying for the family hears their subscription won't stop by itself
  // (on the iPhone, where Apple's subscription page opens).
  const paying = mySubscription(plan.data) !== null;
  if (state.status !== 'ready') return null;
  return (
    <AccountPage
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
