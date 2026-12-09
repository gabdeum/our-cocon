// Spec 095 FR-011 and Edge cases: Menu › Plan in each state, the notes for subscribing early, two
// subscribers and a failed renewal, and what the iPhone and the web offer.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import type { MyPlan } from '@cocon/schemas';
import { render } from '../../test/render';
import { expectAccessible } from '../../test/axe';
import { PlanSettings, type PlanSettingsProps } from './PlanSettings';

afterEach(cleanup);

const NOW = new Date('2026-12-04T12:00:00');
const base: MyPlan = { state: 'free', changes_at: '2027-01-03T12:00:00', free_until: '2027-01-03T12:00:00', track: 'standard', complimentary_until: null, subscriptions: [], can_buy: true };
const sub = (over: Partial<MyPlan['subscriptions'][number]> = {}): MyPlan['subscriptions'][number] => ({ member_name: 'Alex', status: 'active', expires_at: '2027-01-03T12:00:00', environment: 'production', mine: false, ...over });

function setup(plan: MyPlan, over: Partial<PlanSettingsProps> = {}) {
  const props: PlanSettingsProps = { plan, loadFailed: false, canBuy: true, onSubscribe: vi.fn(), onRestore: vi.fn().mockResolvedValue('found'), onManage: vi.fn(), openUrl: vi.fn(), onBack: vi.fn(), now: NOW, ...over };
  const view = render(<PlanSettings {...props} />);
  return { props, view };
}

describe('Settings › Plan', () => {
  it('free: the end date, subscribing early allowed and explained', async () => {
    const { props, view } = setup(base);
    expect(screen.getByText('Free until January 3 2027')).toBeTruthy();
    expect(screen.getByText('Your free time ends on January 3 2027. Subscribing now starts the plan today.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Subscribe' }));
    expect(props.onSubscribe).toHaveBeenCalled();
    await expectAccessible(view.container);
  });

  it('US2: subscribed by Alex, with the renewal date; Alex manages it, others may still buy', () => {
    setup({ ...base, state: 'subscribed', subscriptions: [sub()] });
    expect(screen.getByText('Subscribed by Alex · renews January 3 2027')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Manage subscription' })).toBeNull();
    cleanup();
    const { props } = setup({ ...base, state: 'subscribed', subscriptions: [sub({ mine: true })], can_buy: false });
    expect(screen.queryByRole('button', { name: 'Subscribe' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Manage subscription' }));
    expect(props.onManage).toHaveBeenCalled();
  });

  it('two subscribers: both are listed, with how one can cancel', () => {
    setup({ ...base, state: 'subscribed', subscriptions: [sub(), sub({ member_name: 'Gabriel', mine: true })] });
    expect(screen.getByText("Alex's subscription")).toBeTruthy();
    expect(screen.getByText("Gabriel's subscription")).toBeTruthy();
    expect(screen.getByText("You're both subscribed. One of you can cancel in Settings › Apple Account › Subscriptions.")).toBeTruthy();
  });

  it("a failed renewal in Apple's grace period says to check the payment details", () => {
    setup({ ...base, state: 'subscribed', subscriptions: [sub({ status: 'grace' })] });
    expect(screen.getByText("Apple couldn't renew the subscription. Check your payment details in Settings › Apple Account.")).toBeTruthy();
    expect(screen.getByText('Apple is retrying the payment')).toBeTruthy();
  });

  it('US1: read-only says nothing is deleted', () => {
    setup({ ...base, state: 'read_only', changes_at: null });
    expect(screen.getByText('Free period ended')).toBeTruthy();
    expect(screen.getByText('Everyone still sees everything, and nothing is deleted. Subscribe to keep adding things.')).toBeTruthy();
  });

  it('US5: a free plan reads "Free, courtesy of Our Cocon" (with its date when it has one)', () => {
    setup({ ...base, state: 'complimentary', complimentary_until: 'infinity' });
    expect(screen.getByText('Free, courtesy of Our Cocon')).toBeTruthy();
    cleanup();
    setup({ ...base, state: 'complimentary', complimentary_until: '2027-03-03T12:00:00' });
    expect(screen.getByText('Free, courtesy of Our Cocon, until March 3 2027')).toBeTruthy();
  });

  it('US3: Restore purchases says what it found', async () => {
    const onRestore = vi.fn().mockResolvedValueOnce('none').mockResolvedValueOnce('otherAccount');
    setup(base, { onRestore });
    fireEvent.click(screen.getByRole('button', { name: 'Restore purchases' }));
    await act(async () => undefined);
    expect(screen.getByText('No subscription found for this Apple Account.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Restore purchases' }));
    await act(async () => undefined);
    expect(screen.getByText('This Apple Account already pays for another Cocon. Sign in to that Cocon, or subscribe with a different Apple Account.')).toBeTruthy();
  });

  it('on the web: "Subscribe from the iPhone app", no buttons', () => {
    setup({ ...base, state: 'read_only' }, { canBuy: false, appStoreUrl: 'https://apps.apple.com/app/id1' });
    expect(screen.getByText('Subscribe from the iPhone app')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Subscribe' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Restore purchases' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Get the iPhone app' })).toBeTruthy();
  });
});
