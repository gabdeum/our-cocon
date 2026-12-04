// Spec 095 FR-013: Home's banner from 5 days before the end (founders say "free time"), the
// read-only banner on the four tabs, nothing for free plans and subscriptions; a tap opens the paywall.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { MyPlan } from '@cocon/schemas';
import { PlanStateProvider } from '../../lib/plan-state';
import { PlanBanner, type PlanBannerScreen } from './PlanBanner';

const push = vi.fn();

afterEach(() => {
  cleanup();
  push.mockReset();
});

const NOW = new Date('2026-12-29T12:00:00');
const plan = (over: Partial<MyPlan>): MyPlan => ({ state: 'free', changes_at: '2027-01-03T12:00:00', free_until: '2027-01-03T12:00:00', track: 'standard', complimentary_until: null, subscriptions: [], can_buy: true, ...over });
const show = (p: MyPlan | null, screenName: PlanBannerScreen = 'home') =>
  render(
    <PlanStateProvider value={p ? { plan: p, openPaywall: (source) => push(`/plan/subscribe?source=${source}`) } : null}>
      <PlanBanner screen={screenName} now={NOW} />
    </PlanStateProvider>,
  );

describe('PlanBanner', () => {
  it('US1: Home says when the free month ends, 5 days before; a tap opens the paywall', () => {
    show(plan({}));
    fireEvent.click(screen.getByRole('button', { name: 'Your free month ends on January 3 2027. Subscribe to keep adding things.' }));
    expect(push).toHaveBeenCalledWith('/plan/subscribe?source=banner');
  });

  it('founders read "free time"; nothing earlier than 5 days, nor on the other tabs', () => {
    show(plan({ track: 'founders' }));
    expect(screen.getByText('Your free time ends on January 3 2027. Subscribe to keep adding things.')).toBeTruthy();
    cleanup();
    show(plan({ changes_at: '2027-01-20T12:00:00' }));
    expect(screen.queryByRole('button')).toBeNull();
    cleanup();
    show(plan({}), 'calendar');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('read-only: every main tab says so', () => {
    for (const tab of ['home', 'calendar', 'recipes', 'groceries'] as const) {
      show(plan({ state: 'read_only', changes_at: null }), tab);
      fireEvent.click(screen.getByRole('button', { name: 'Your free period has ended. Subscribe to keep adding things.' }));
      cleanup();
    }
    expect(push).toHaveBeenCalledWith('/plan/subscribe?source=trial_end');
  });

  it('US5: free plans and subscribed families see nothing; nor does a screen without the plan', () => {
    show(plan({ state: 'complimentary', changes_at: null }));
    expect(screen.queryByRole('button')).toBeNull();
    cleanup();
    show(plan({ state: 'subscribed', changes_at: '2027-01-01T12:00:00' }));
    expect(screen.queryByRole('button')).toBeNull();
    cleanup();
    show(null);
    expect(screen.queryByRole('button')).toBeNull();
  });
});
