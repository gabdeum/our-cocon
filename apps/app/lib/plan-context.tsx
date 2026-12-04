import { useEffect, type ReactNode } from 'react';
import { router, usePathname, type Href } from 'expo-router';
import { dismissOverlays } from '@cocon/ui';
import { usePlan } from './plan';
import { paywallHref, PlanStateProvider, type PaywallSource } from './plan-state';
import { onReadOnly } from './read-only';

const openPaywall = (source: PaywallSource) => router.push(paywallHref(source) as Href);

/** Spec 095: the plan for the banners, from the root layout. */
export function PlanProvider({ children }: { children: ReactNode }) {
  const plan = usePlan();
  return <PlanStateProvider value={plan.data ? { plan: plan.data, openPaywall } : null}>{children}</PlanStateProvider>;
}

/** FR-014: a refused write closes any open sheet and opens the paywall, on the iPhone and the web (which shows its own copy). */
export function PaywallGate() {
  const pathname = usePathname();
  useEffect(
    () =>
      onReadOnly(() => {
        if (pathname.startsWith('/plan/subscribe')) return;
        // The sheet or dialog the save came from would hide the paywall: close it first.
        dismissOverlays();
        openPaywall('blocked_write');
      }),
    [pathname],
  );
  return null;
}
