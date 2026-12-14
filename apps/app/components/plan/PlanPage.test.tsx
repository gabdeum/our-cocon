// Spec 102: Menu › Plan with the subscription on it (OC-Plan, OC-PlanSubscribed, OC-PlanEnded,
// OC-MenuSplit-Plan): every 095 state's card (SC-004), Subscribe on the page (SC-001), the sheet a
// refused write opens (SC-002), Manage subscription for the subscriber only (SC-003), the Founders'
// circle (FR-006), Apple's terms (FR-007) and the web (FR-008). The paywall's cases (spec 095) live here now.
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import type { MyPlan } from '@cocon/schemas';
import { render } from '../../test/render';
import { expectAccessible } from '../../test/axe';
import { fakeTracker } from '../../test/fakes';
import { SettingsFrameProvider } from '../settings/settings-frame';
import { PlanPage, type PlanPageProps } from './PlanPage';

vi.mock('expo-router', () => ({ router: { replace: vi.fn(), push: vi.fn(), back: vi.fn(), canGoBack: () => true }, usePathname: () => '/settings/plan' }));

afterEach(cleanup);

const NOW = new Date('2026-12-22T12:00:00');
const free: MyPlan = { state: 'free', changes_at: '2027-01-03T12:00:00', free_until: '2027-01-03T12:00:00', track: 'standard', complimentary_until: null, subscriptions: [], can_buy: true };
const sub = (over: Partial<MyPlan['subscriptions'][number]> = {}): MyPlan['subscriptions'][number] => ({ member_name: 'Alex', status: 'active', expires_at: '2027-01-03T12:00:00', environment: 'production', mine: false, ...over });
const subscribed = (subs = [sub()]): MyPlan => ({ ...free, state: 'subscribed', changes_at: null, subscriptions: subs, can_buy: false });
const ended: MyPlan = { ...free, state: 'read_only', changes_at: null, free_until: '2026-12-01T12:00:00' };

function props(over: Partial<PlanPageProps> = {}): PlanPageProps {
  return {
    plan: free,
    loadFailed: false,
    surface: 'plan_page',
    source: 'settings',
    canBuy: true,
    price: '$2.99',
    onSubscribe: vi.fn().mockResolvedValue('subscribed'),
    onRestore: vi.fn().mockResolvedValue('found'),
    onManage: vi.fn(),
    founder: false,
    onLeaveFounders: vi.fn().mockResolvedValue(12),
    members: [
      { display_name: 'Alex', color: 'sky' },
      { display_name: 'Gabriel', color: 'honey' },
    ],
    openUrl: vi.fn(),
    onClose: vi.fn(),
    tracker: fakeTracker(),
    now: NOW,
    ...over,
  };
}
function setup(over: Partial<PlanPageProps> = {}) {
  const p = props(over);
  const view = render(<PlanPage {...p} />);
  return { p, view };
}
const flush = () => act(async () => undefined);
const subscribe = () => screen.getByRole('button', { name: 'Subscribe' });

describe('Plan page: each 095 state (SC-004)', () => {
  it('free time: honey card with the date and days left, the price card, the early note, Whole family', async () => {
    const { view } = setup();
    expect(screen.getByTestId('plan-status-honey')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Free until January 3 2027' })).toBeTruthy();
    expect(screen.getByText('Every feature, for everyone in your family. After that, one subscription covers the whole family.')).toBeTruthy();
    expect(screen.getByText('12 days left')).toBeTruthy();
    expect(screen.getByTestId('scope-family')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Plan, whole family' })).toBeTruthy();
    for (const text of ['$2.99', 'per month for the whole family', 'Everyone in your family, on every device', 'Family plans, to-dos, recipes and groceries', 'Your AI assistants keep helping']) {
      expect(screen.getByText(text)).toBeTruthy();
    }
    expect(screen.getByText('Your free time ends on January 3 2027. Subscribing now starts the plan today.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Restore purchases' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Manage subscription' })).toBeNull();
    await expectAccessible(view.container);
  });

  it('one day left says so in the singular', () => {
    setup({ plan: { ...free, free_until: '2026-12-23T08:00:00' } });
    expect(screen.getByText('1 day left')).toBeTruthy();
  });

  it('free period ended: warn card, nothing deleted, the price card without the early note', () => {
    setup({ plan: ended });
    expect(screen.getByTestId('plan-status-warn')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Free period ended' })).toBeTruthy();
    expect(screen.getByText('Everyone still sees everything, and nothing is deleted. Subscribe to keep adding things.')).toBeTruthy();
    expect(subscribe()).toBeTruthy();
    expect(screen.queryByText(/Subscribing now starts the plan today/)).toBeNull();
  });

  it('subscribed: sage card by whom and the renewal, the subscriptions list, no price card', () => {
    setup({ plan: subscribed() });
    expect(screen.getByTestId('plan-status-sage')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Subscribed' })).toBeTruthy();
    expect(screen.getByText('By Alex · renews January 3 2027. Everyone in your family can use everything.')).toBeTruthy();
    const list = screen.getByRole('region', { name: 'Subscriptions' });
    expect(within(list).getByText("Alex's subscription")).toBeTruthy();
    expect(within(list).getByText('$2.99 a month · renews January 3 2027')).toBeTruthy();
    expect(screen.queryByTestId('price-card')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Subscribe' })).toBeNull();
  });

  it('complimentary: "Free, courtesy of Our Cocon", with its date when it has one', () => {
    setup({ plan: { ...free, state: 'complimentary', complimentary_until: 'infinity', can_buy: false } });
    expect(screen.getByTestId('plan-status-sage')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Free, courtesy of Our Cocon' })).toBeTruthy();
    expect(screen.queryByTestId('price-card')).toBeNull();
    cleanup();
    setup({ plan: { ...free, state: 'complimentary', complimentary_until: '2027-03-03T12:00:00', can_buy: false } });
    expect(screen.getByRole('heading', { name: 'Free, courtesy of Our Cocon, until March 3 2027' })).toBeTruthy();
  });

  it("grace: Apple couldn't renew, in a warn card; the row says Apple is retrying", () => {
    setup({ plan: subscribed([sub({ status: 'grace' })]) });
    expect(screen.getByTestId('plan-status-warn')).toBeTruthy();
    expect(screen.getByText("Apple couldn't renew the subscription. Check your payment details in Settings › Apple Account.")).toBeTruthy();
    expect(screen.getByText('Apple is retrying the payment')).toBeTruthy();
  });

  it('both subscribed: both listed, with how one can cancel', () => {
    setup({ plan: subscribed([sub(), sub({ member_name: 'Gabriel', mine: true })]) });
    expect(screen.getByText("You're both subscribed. One of you can cancel in Settings › Apple Account › Subscriptions.")).toBeTruthy();
    expect(screen.getByText("Alex's subscription")).toBeTruthy();
    expect(screen.getByText("Gabriel's subscription")).toBeTruthy();
  });

  it('web (FR-008): the price card says to subscribe from the iPhone app; no Subscribe, Restore or Manage', () => {
    const { p } = setup({ canBuy: false, price: '$3', appStoreUrl: 'https://apps.apple.com/app/id1' });
    expect(screen.getByText('$3')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Subscribe from the iPhone app' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Subscribe' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Restore purchases' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Get the iPhone app' }));
    expect(p.openUrl).toHaveBeenCalledWith('https://apps.apple.com/app/id1');
    cleanup();
    setup({ canBuy: false, plan: subscribed([sub({ mine: true })]) });
    expect(screen.queryByRole('button', { name: 'Manage subscription' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Restore purchases' })).toBeNull();
  });

  it('web without the App Store link yet: no link', () => {
    setup({ canBuy: false, price: '$3' });
    expect(screen.queryByRole('button', { name: 'Get the iPhone app' })).toBeNull();
  });

  it("FR-007: Apple's terms and the two links show in every state", () => {
    for (const plan of [free, ended, subscribed()]) {
      const { p } = setup({ plan });
      expect(screen.getByText(/Payment is charged to your Apple Account when you confirm/)).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Terms of Use' }));
      fireEvent.click(screen.getByRole('button', { name: 'Privacy Policy' }));
      expect(p.openUrl).toHaveBeenCalledWith('https://ourcocon.com/terms');
      expect(p.openUrl).toHaveBeenCalledWith('https://ourcocon.com/privacy');
      cleanup();
    }
  });
});

describe('Subscribe on the page (FR-003)', () => {
  it('SC-001: Subscribe starts the purchase; once paid, the page shows Subscribed without leaving', async () => {
    // A store fake: paying turns the family's plan into a subscription, as the route's refresh does.
    function Harness(p: PlanPageProps) {
      const [plan, setPlan] = useState<MyPlan>(free);
      return (
        <PlanPage
          {...p}
          plan={plan}
          onSubscribe={async () => {
            setPlan(subscribed([sub({ member_name: 'Gabriel', mine: true })]));
            return 'subscribed';
          }}
        />
      );
    }
    const p = props();
    render(<Harness {...p} />);
    fireEvent.click(subscribe());
    await flush();
    expect(screen.getByRole('heading', { name: 'Subscribed' })).toBeTruthy();
    expect(screen.getByText("You're subscribed. Thank you!")).toBeTruthy();
    expect(p.onClose).not.toHaveBeenCalled();
  });

  it('says nothing when cancelled in Apple’s sheet, and each failure in 095’s words, staying on the page', async () => {
    const onSubscribe = vi.fn().mockResolvedValueOnce('cancelled').mockResolvedValueOnce('failed').mockResolvedValueOnce('unverified').mockResolvedValueOnce('otherAccount').mockResolvedValueOnce('noPurchase');
    const { p } = setup({ onSubscribe });
    fireEvent.click(subscribe());
    await flush();
    expect(screen.queryByRole('status')).toBeNull();
    for (const text of [
      "The purchase didn't go through. You haven't been charged.",
      "Your purchase went through, but we couldn't confirm it yet. In a minute, tap Restore purchases in Menu › Plan.",
      'This Apple Account already pays for another Cocon. Sign in to that Cocon, or subscribe with a different Apple Account.',
      /Apple didn't finish the purchase\. .* If this Apple Account already pays for another Cocon/,
    ]) {
      fireEvent.click(subscribe());
      await flush();
      expect(screen.getByText(text)).toBeTruthy();
    }
    expect(p.onClose).not.toHaveBeenCalled();
  });

  it("waits while our server checks the purchase, never over Apple's sheet", async () => {
    let checking: () => void = () => undefined;
    let finish: (v: 'subscribed') => void = () => undefined;
    const onSubscribe = vi.fn((onChecking: () => void) => {
      checking = onChecking;
      return new Promise<'subscribed'>((resolve) => (finish = resolve));
    });
    setup({ onSubscribe });
    fireEvent.click(subscribe());
    await flush();
    expect(screen.getByRole('button', { name: 'Subscribing…' })).toBeTruthy();
    expect(screen.queryByRole('progressbar')).toBeNull();
    await act(async () => checking());
    expect(screen.getByRole('progressbar', { name: 'Setting up your subscription…' })).toBeTruthy();
    expect(screen.getByText('This can take a few seconds. Keep the app open.')).toBeTruthy();
    await act(async () => finish('subscribed'));
    expect(screen.queryByRole('progressbar')).toBeNull();
  });

  it('waits for the price before Subscribe can be pressed', () => {
    setup({ price: null });
    expect(screen.getByText('Loading the price…')).toBeTruthy();
    expect(subscribe().getAttribute('aria-disabled')).toBe('true');
  });

  it("US3: Restore purchases finds the subscription, says there is none, or that it is another account's", async () => {
    const onRestore = vi.fn().mockResolvedValueOnce('none').mockResolvedValueOnce('otherAccount').mockResolvedValueOnce('found');
    const { p } = setup({ onRestore });
    for (const text of ['No subscription found for this Apple Account.', 'This Apple Account already pays for another Cocon. Sign in to that Cocon, or subscribe with a different Apple Account.', 'Your subscription is back.']) {
      fireEvent.click(screen.getByRole('button', { name: 'Restore purchases' }));
      await flush();
      expect(screen.getByText(text)).toBeTruthy();
    }
    expect(p.tracker.track).toHaveBeenCalledWith('restore_purchases_tapped', { found: false, surface: 'plan_page' });
    expect(p.tracker.track).toHaveBeenCalledWith('restore_purchases_tapped', { found: true, surface: 'plan_page' });
  });

  it('says it is looking while our server checks a restored purchase', async () => {
    setup({ onRestore: vi.fn((onChecking: () => void) => (onChecking(), new Promise<'found'>(() => undefined))) });
    fireEvent.click(screen.getByRole('button', { name: 'Restore purchases' }));
    await flush();
    expect(screen.getByRole('progressbar', { name: 'Looking for your subscription…' })).toBeTruthy();
  });

  it('paywall_viewed once, with what opened it and where, when the price shows', () => {
    const { p, view } = setup({ source: 'banner' });
    view.rerender(<PlanPage {...props({ tracker: p.tracker, source: 'banner' })} />);
    expect(p.tracker.track).toHaveBeenCalledTimes(1);
    expect(p.tracker.track).toHaveBeenCalledWith('paywall_viewed', { source: 'banner', surface: 'plan_page' });
    cleanup();
    const { p: q } = setup({ plan: subscribed() });
    expect(q.tracker.track).not.toHaveBeenCalled();
  });
});

describe('the Plan sheet (FR-005)', () => {
  it('SC-002: a refused write opens it over the screen; subscribing thanks and closes it', async () => {
    const { p } = setup({ surface: 'plan_sheet', source: 'blocked_write', plan: ended });
    expect(p.tracker.track).toHaveBeenCalledWith('paywall_viewed', { source: 'blocked_write', surface: 'plan_sheet' });
    expect(screen.getByRole('heading', { name: 'Plan, whole family' })).toBeTruthy();
    expect(screen.getByTestId('scope-family')).toBeTruthy();
    fireEvent.click(subscribe());
    await flush();
    expect(p.onClose).toHaveBeenCalledOnce();
    expect(screen.getByText("You're subscribed. Thank you!")).toBeTruthy();
  });

  it('closes before saying any other outcome, so the message is not hidden under it; a cancel leaves it open', async () => {
    const onSubscribe = vi.fn().mockResolvedValueOnce('cancelled').mockResolvedValueOnce('failed');
    const { p } = setup({ surface: 'plan_sheet', plan: ended, onSubscribe });
    fireEvent.click(subscribe());
    await flush();
    expect(p.onClose).not.toHaveBeenCalled();
    fireEvent.click(subscribe());
    await flush();
    expect(p.onClose).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Restore purchases' }));
    await flush();
    expect(p.onClose).toHaveBeenCalledTimes(2);
    expect(p.tracker.track).toHaveBeenCalledWith('restore_purchases_tapped', { found: true, surface: 'plan_sheet' });
  });

  it('Close closes it', () => {
    const { p } = setup({ surface: 'plan_sheet', plan: ended });
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(p.onClose).toHaveBeenCalled();
  });
});

describe('Manage subscription (FR-004)', () => {
  it('SC-003: only the one who pays sees it; it opens Apple’s sheet and is tracked', () => {
    setup({ plan: subscribed([sub()]) });
    expect(screen.queryByRole('button', { name: 'Manage subscription' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Restore purchases' })).toBeTruthy();
    cleanup();
    const { p } = setup({ plan: subscribed([sub({ member_name: 'Gabriel', mine: true })]) });
    expect(screen.getByText('Manage opens Apple\'s subscription sheet: change, cancel or see your receipts. Only Gabriel, who pays, sees this button.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Manage subscription' }));
    expect(p.onManage).toHaveBeenCalledOnce();
    expect(p.tracker.track).toHaveBeenCalledWith('plan_manage_opened', {});
  });
});

describe("Founders' circle (FR-006, spec 080)", () => {
  it('is not there for a family that is not in the circle', () => {
    setup();
    expect(screen.queryByRole('region', { name: "Founders' circle" })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Leave the circle' })).toBeNull();
  });

  it('shows for founders, with its hint', () => {
    setup({ founder: true });
    const group = screen.getByRole('region', { name: "Founders' circle" });
    expect(within(group).getByText('Your family is a founder')).toBeTruthy();
    expect(within(group).getByText('A 2-minute check-in every 2 weeks. Each one adds a free month, up to 6.')).toBeTruthy();
    expect(within(group).getByText('Only founder families see this.')).toBeTruthy();
  });

  it('asks before leaving, then leaves and tracks the days in the circle', async () => {
    const { p } = setup({ founder: true });
    fireEvent.click(screen.getByRole('button', { name: 'Leave the circle' }));
    expect(screen.getByText("Leave the Founders' circle?")).toBeTruthy();
    expect(screen.getByText("Check-ins stop, and your place goes to nobody else. Free time you've already earned stays.")).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Leave' }));
    await flush();
    expect(p.onLeaveFounders).toHaveBeenCalledOnce();
    expect(p.tracker.track).toHaveBeenCalledWith('founders_left', { days_in_circle: 12 });
  });

  it('"Stay" keeps the family in the circle', () => {
    const { p } = setup({ founder: true });
    fireEvent.click(screen.getByRole('button', { name: 'Leave the circle' }));
    fireEvent.click(screen.getByRole('button', { name: 'Stay' }));
    expect(p.onLeaveFounders).not.toHaveBeenCalled();
    expect(screen.queryByText("Leave the Founders' circle?")).toBeNull();
  });

  it('says so when leaving fails', async () => {
    const { p } = setup({ founder: true, onLeaveFounders: vi.fn().mockResolvedValue(null) });
    fireEvent.click(screen.getByRole('button', { name: 'Leave the circle' }));
    fireEvent.click(screen.getByRole('button', { name: 'Leave' }));
    await flush();
    expect(screen.getByText("Couldn't save. Try again.")).toBeTruthy();
    expect(p.tracker.track).not.toHaveBeenCalledWith('founders_left', expect.anything());
  });

  it('can’t be left offline', () => {
    setup({ founder: true, offline: true });
    expect(screen.getByRole('button', { name: 'Leave the circle' }).getAttribute('aria-disabled')).toBe('true');
  });
});

describe('beside the Menu pane from 960 (OC-MenuSplit-Plan)', () => {
  const split = (over: Partial<PlanPageProps> = {}) =>
    render(
      <SettingsFrameProvider value={{ split: true, sub: false, columns: 1 }}>
        <PlanPage {...props(over)} />
      </SettingsFrameProvider>,
    );

  it('the price card sits to the right of the status card, in a 760 column, with no way back', () => {
    split();
    const columns = screen.getByTestId('plan-columns');
    const [left, right] = Array.from(columns.children) as [HTMLElement, HTMLElement];
    expect(within(left).getByTestId('plan-status-honey')).toBeTruthy();
    expect(within(left).getByText(/Payment is charged/)).toBeTruthy();
    expect(within(right).getByTestId('price-card')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Plan, whole family', level: 1 })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Back to Menu' })).toBeNull();
  });

  it('subscribed: one column, as there is no price card', () => {
    split({ plan: subscribed() });
    expect(screen.queryByTestId('plan-columns')).toBeNull();
  });
});
