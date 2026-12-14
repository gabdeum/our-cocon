import { createContext, useContext } from 'react';
import type { MyPlan } from '@cocon/schemas';

/**
 * Spec 095: the family's plan for the banners (FR-013), with the way to the Plan page. Set once at the
 * root (plan-context.tsx); a screen rendered without it (in its tests) shows no banner.
 */
export type PaywallSource = 'trial_end' | 'settings' | 'blocked_write' | 'banner';
/** Spec 102 FR-005: a refused write opens the Plan sheet (`/plan`); a banner, the Plan page. */
export const paywallHref = (source: PaywallSource) => (source === 'blocked_write' ? `/plan?source=${source}` : `/settings/plan?source=${source}`);

export interface PlanState {
  plan: MyPlan;
  openPaywall: (source: PaywallSource) => void;
}

const PlanStateContext = createContext<PlanState | null>(null);
export const usePlanState = () => useContext(PlanStateContext);
export const PlanStateProvider = PlanStateContext.Provider;
