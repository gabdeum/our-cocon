import { trialEndingSoon } from '@cocon/schemas';
import { StatusBanner } from '@cocon/ui';
import { planDate } from '../../lib/plan-words';
import { usePlanState } from '../../lib/plan-state';
import { strings } from '../../strings';

export type PlanBannerScreen = 'home' | 'calendar' | 'recipes' | 'groceries';

/**
 * Spec 095 FR-013: Home says when the free time ends, from 5 days before (honey); once the family is
 * read-only, Home, Calendar, Recipes and Groceries say so (warn-soft). Tapping opens the Plan page (spec 102).
 * Free plans and subscriptions see nothing. Shown in OfflineBanner's place when online (never two).
 */
export function PlanBanner({ screen, now = new Date() }: { screen: PlanBannerScreen; now?: Date }) {
  const state = usePlanState();
  const b = strings.planBanner;
  if (!state) return null;
  const { plan, openPaywall } = state;
  if (plan.state === 'read_only') {
    return <StatusBanner tone="warn" message={b.ended} onPress={() => openPaywall('trial_end')} pressHint={b.open} />;
  }
  if (screen === 'home' && plan.changes_at && trialEndingSoon(plan, now)) {
    const date = planDate(plan.changes_at, now);
    const message = plan.track === 'founders' ? b.endingTime(date) : b.endingMonth(date);
    return <StatusBanner tone="honey" message={message} onPress={() => openPaywall('banner')} pressHint={b.open} />;
  }
  return null;
}
