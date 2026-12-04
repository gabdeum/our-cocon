import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { loadMyPlan } from '@cocon/data';
import { onReadOnly } from './read-only';
import { useSession } from './session';

/**
 * Spec 095 FR-004, FR-010: the family's plan, as `my_plan()` gives it. Its key starts with
 * `family_subscriptions`, so a purchase by anyone in the family refetches it for everyone (the
 * family's live channel); it also refetches when its state is due to change (the end of the free
 * time, of a paid period) and when a write is refused, so a phone left open flips on time.
 */
export const PLAN_KEY = ['family_subscriptions', 'my_plan'] as const;

/** Longest wait setTimeout takes (about 24.8 days); later changes are picked up on the next load. */
const MAX_WAIT_MS = 2_147_483_647;

export function usePlan() {
  const { client, state } = useSession();
  const queryClient = useQueryClient();
  const plan = useQuery({ queryKey: PLAN_KEY, queryFn: () => loadMyPlan(client), enabled: state.status === 'ready', staleTime: 60_000 });
  const changesAt = plan.data?.changes_at ?? null;

  useEffect(() => {
    if (!changesAt) return;
    const wait = new Date(changesAt).getTime() - Date.now() + 1000;
    if (wait > MAX_WAIT_MS) return;
    const timer = setTimeout(() => void queryClient.invalidateQueries({ queryKey: PLAN_KEY }), Math.max(wait, 0));
    return () => clearTimeout(timer);
  }, [changesAt, queryClient]);

  useEffect(() => onReadOnly(() => void queryClient.invalidateQueries({ queryKey: PLAN_KEY })), [queryClient]);

  return plan;
}
