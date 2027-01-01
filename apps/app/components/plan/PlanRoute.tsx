import { useMemo } from 'react';
import { Linking } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { isFounder, PLAN_PRICE_USD } from '@cocon/schemas';
import { useOnline } from '../../lib/online';
import { PLAN_KEY, usePlan } from '../../lib/plan';
import type { PaywallSource } from '../../lib/plan-state';
import { useSession } from '../../lib/session';
import { createStore } from '../../lib/store';
import { config } from '../../lib/tracker';
import { strings } from '../../strings';
import { FoundersJoinRow } from '../founders/FoundersJoinRow';
import { PlanPage, type PlanSurface } from './PlanPage';

const SOURCES: readonly PaywallSource[] = ['trial_end', 'settings', 'blocked_write', 'banner'];

/**
 * The Plan page's data and actions (spec 102), for `/settings/plan` (pushed) and `/plan` (the sheet a
 * refused write opens). `?source=` says what opened it, for `paywall_viewed`.
 */
export function PlanRoute({ surface, onClose }: { surface: PlanSurface; onClose: () => void }) {
  const { state, client, api, tracker, refresh } = useSession();
  const queryClient = useQueryClient();
  const online = useOnline();
  const plan = usePlan();
  const params = useLocalSearchParams<{ source?: string }>();
  const fallback: PaywallSource = surface === 'plan_sheet' ? 'blocked_write' : 'settings';
  const source = SOURCES.includes(params.source as PaywallSource) ? (params.source as PaywallSource) : fallback;
  const store = useMemo(() => createStore(client), [client]);
  const storePrice = useQuery({ queryKey: ['app_store_price'], queryFn: () => store.price(), enabled: store.available, staleTime: 60 * 60_000, retry: 1 });
  // The App Store's price on the iPhone (null while it loads); `PLAN_PRICE_USD` on the web, or when the App Store doesn't answer.
  const usd = strings.onboarding.plan.price(PLAN_PRICE_USD);
  const price = store.available ? (storePrice.data ?? (storePrice.isError || storePrice.isSuccess ? usd : null)) : usd;
  const refreshPlan = () => queryClient.invalidateQueries({ queryKey: PLAN_KEY });
  const ready = state.status === 'ready' ? state : null;

  return (
    <PlanPage
      plan={plan.data ?? null}
      loadFailed={plan.isError && !plan.data}
      surface={surface}
      source={source}
      canBuy={store.available}
      price={price}
      onSubscribe={async (onChecking) => {
        // The purchase carries the buyer's id (spec 095): never without it.
        if (!ready) return 'failed';
        const result = await store.buy(ready.userId, onChecking);
        if (result === 'subscribed') await refreshPlan();
        return result;
      }}
      onRestore={async (onChecking) => {
        const result = await store.restore(onChecking);
        if (result === 'found') await refreshPlan();
        return result;
      }}
      onManage={() => void store.manage().catch(() => undefined)}
      founder={ready !== null && isFounder(ready.family)}
      onLeaveFounders={async () => {
        const result = await api.leaveFoundersCircle();
        if (!result.ok) return null;
        await refresh();
        return result.data;
      }}
      joinFounders={surface === 'plan_page' ? <FoundersJoinRow /> : null}
      members={ready?.members ?? []}
      offline={!online}
      appStoreUrl={config.appStoreUrl}
      openUrl={(url) => void Linking.openURL(url)}
      onClose={onClose}
      tracker={tracker}
    />
  );
}
