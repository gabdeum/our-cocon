import { useEffect, useMemo, useRef } from 'react';
import { Linking } from 'react-native';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Paywall } from '../../components/plan/Paywall';
import { PLAN_KEY } from '../../lib/plan';
import { useSession } from '../../lib/session';
import { createStore } from '../../lib/store';
import { config } from '../../lib/tracker';

const SOURCES = ['trial_end', 'settings', 'blocked_write', 'banner'] as const;
type Source = (typeof SOURCES)[number];

/** /plan/subscribe (spec 095 FR-012): the paywall, from a refused write, a banner or Menu › Plan. */
export default function SubscribeRoute() {
  const { state, client, tracker } = useSession();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ source?: string }>();
  const source: Source = SOURCES.includes(params.source as Source) ? (params.source as Source) : 'settings';
  const store = useMemo(() => createStore(client), [client]);
  const price = useQuery({ queryKey: ['app_store_price'], queryFn: () => store.price(), enabled: store.available, staleTime: 60 * 60_000, retry: 1 });
  const viewed = useRef(false);
  useEffect(() => {
    if (viewed.current) return;
    viewed.current = true;
    tracker.track('paywall_viewed', { source });
  }, [source, tracker]);

  const userId = state.status === 'ready' ? state.userId : '';
  const refresh = () => queryClient.invalidateQueries({ queryKey: PLAN_KEY });
  return (
    <Paywall
      canBuy={store.available}
      price={price.data ?? null}
      onSubscribe={async (onChecking) => {
        const result = await store.buy(userId, onChecking);
        if (result === 'subscribed') await refresh();
        return result;
      }}
      onRestore={async (onChecking) => {
        const result = await store.restore(onChecking);
        tracker.track('restore_purchases_tapped', { found: result === 'found' });
        if (result === 'found') await refresh();
        return result;
      }}
      appStoreUrl={config.appStoreUrl}
      openUrl={(url) => void Linking.openURL(url)}
      onClose={() => (router.canGoBack() ? router.back() : router.replace('/' as Href))}
    />
  );
}
