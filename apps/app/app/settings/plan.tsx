import { useMemo } from 'react';
import { Linking } from 'react-native';
import { router, type Href } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { PlanSettings } from '../../components/settings/PlanSettings';
import { paywallHref } from '../../lib/plan-state';
import { PLAN_KEY, usePlan } from '../../lib/plan';
import { useSession } from '../../lib/session';
import { createStore } from '../../lib/store';
import { config } from '../../lib/tracker';
import { SettingsShell } from '../../components/settings/SettingsShell';

/** /settings/plan (spec 095 FR-011): the family's plan, pushed from the Menu. */
function PlanSettingsRouteContent() {
  const { client, tracker } = useSession();
  const queryClient = useQueryClient();
  const plan = usePlan();
  const store = useMemo(() => createStore(client), [client]);
  return (
    <PlanSettings
      plan={plan.data ?? null}
      loadFailed={plan.isError && !plan.data}
      canBuy={store.available}
      onSubscribe={() => router.push(paywallHref('settings') as Href)}
      onRestore={async () => {
        const result = await store.restore();
        tracker.track('restore_purchases_tapped', { found: result === 'found' });
        if (result === 'found') await queryClient.invalidateQueries({ queryKey: PLAN_KEY });
        return result;
      }}
      onManage={() => void store.manage()}
      appStoreUrl={config.appStoreUrl}
      openUrl={(url) => void Linking.openURL(url)}
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/menu' as Href))}
    />
  );
}

/** Spec 101: beside the Menu pane from 960. */
export default function PlanSettingsRoute() {
  return (
    <SettingsShell page="plan">
      <PlanSettingsRouteContent />
    </SettingsShell>
  );
}
