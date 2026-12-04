// Spec 088 through the Plan step: US1 (the free month explained), US2 (join the Founders' circle),
// US3 (no places left), the race edge case, a failed save, and the events.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ToastProvider } from '../../lib/toast';
import { fakeApi, fakeTracker, family, flush, gabriel } from '../../test/fakes';
import { expectAccessible } from '../../test/axe';

vi.mock('expo-router', () => ({ router: { push: vi.fn(), back: vi.fn(), canGoBack: () => true, replace: vi.fn() } }));
const advance = vi.fn();
const flow = { session: {} as Record<string, unknown> };
vi.mock('./useOnboardingFlow', () => ({
  useOnboardingFlow: () => ({ session: flow.session, kind: 'create', position: () => ({ n: 5, of: 6 }), back: vi.fn(), advance }),
}));

// The iPhone's App Store price, when a test sets one (the web has none).
const store = { price: null as string | null };
vi.mock('../../lib/store', () => ({
  createStore: () => ({ available: store.price !== null, price: async () => store.price }),
}));

const { PlanStep } = await import('./PlanStep');

afterEach(() => {
  cleanup();
  advance.mockReset();
  store.price = null;
});

const martin = { ...family, name: 'The Martin Cocon', founders_joined_at: null, founders_left_at: null };

function setup(api = fakeApi(), fam: Record<string, unknown> = martin) {
  advance.mockResolvedValue(true);
  const tracker = fakeTracker();
  flow.session = { state: { status: 'ready', me: gabriel, family: fam, members: [gabriel] }, api, tracker, refresh: vi.fn() };
  const view = render(<PlanStep />, { wrapper: ToastProvider });
  return { api, tracker, container: view.container };
}

const rows = () => screen.getAllByRole('listitem').map((r) => r.textContent?.slice(1));
const card = (name: string) => screen.getByRole('radio', { name: new RegExp(`^${name}`) });

describe('PlanStep (spec 088)', () => {
  it('US1: explains the free month, with the standard start picked', async () => {
    const { api, tracker, container } = setup();
    await flush();
    expect(screen.getByRole('heading', { name: 'Everything is free while you settle in' })).toBeTruthy();
    expect(screen.getByText('One plan covers the whole family. No card needed today.')).toBeTruthy();
    expect(rows()).toEqual([
      'TodayEvery feature, for everyone you invite.',
      'Day 25We remind you by email and in the app.',
      'Day 30Keep going for $3 a month, or stop. Your recipes stay yours.',
    ]);
    expect(card('1 month free').getAttribute('aria-checked')).toBe('true');
    expect(tracker.track).toHaveBeenCalledWith('onboarding_plan_viewed', { spots_left: 37 });
    expect(screen.queryByRole('button', { name: 'Skip' })).toBeNull();
    await expectAccessible(container);
    fireEvent.click(screen.getByRole('button', { name: 'Start my free month' }));
    await flush();
    expect(api.choosePlan).toHaveBeenCalledWith('standard');
    expect(tracker.track).toHaveBeenCalledWith('onboarding_plan_chosen', { track: 'standard', spots_left: 37 });
    expect(tracker.track).toHaveBeenCalledWith('onboarding_step_completed', expect.objectContaining({ step: 'plan', skipped: false }));
    expect(advance).toHaveBeenCalledWith('plan');
  });

  it('spec 095: on the iPhone the price is the App Store’s, as Apple charges it here', async () => {
    store.price = '2,49 €';
    advance.mockResolvedValue(true);
    flow.session = { state: { status: 'ready', me: gabriel, family: martin, members: [gabriel] }, api: fakeApi(), tracker: fakeTracker(), refresh: vi.fn(), client: { functions: {} } };
    render(<PlanStep />, { wrapper: ToastProvider });
    await flush();
    expect(rows()[2]).toBe('Day 30Keep going for 2,49 € a month, or stop. Your recipes stay yours.');
  });

  it('US2: picking the Founders’ circle changes the timeline and the button, and joins it', async () => {
    const { api, tracker } = setup();
    await flush();
    const founders = card('Up to 6 months free');
    expect(founders.getAttribute('aria-label')).toBe(
      'Up to 6 months free, 37 places left, Answer a few quick questions every 2 weeks about how your family uses the app. Each check-in adds a free month, up to 6.',
    );
    fireEvent.click(founders);
    expect(rows()[1]).toBe('Every 2 weeksWe send you a quick survey. Each one you answer adds a free month, up to 6.');
    expect(rows()[2]).toBe('When your free months endKeep going for $3 a month, or stop. Your recipes stay yours.');
    fireEvent.click(screen.getByRole('button', { name: "Join the Founders' circle" }));
    await flush();
    expect(api.choosePlan).toHaveBeenCalledWith('founders');
    expect(tracker.track).toHaveBeenCalledWith('onboarding_plan_chosen', { track: 'founders', spots_left: 37 });
    expect(tracker.track).toHaveBeenCalledWith('founders_joined', { places_left: 36 });
    expect(advance).toHaveBeenCalledWith('plan');
  });

  for (const [why, foundersPlacesLeft] of [
    ['no places are left', vi.fn().mockResolvedValue({ ok: true, data: 0 })],
    ['the places can’t be read', vi.fn().mockResolvedValue({ ok: false, error: 'failed' })],
  ] as const) {
    it(`US3: only the free month when ${why}`, async () => {
      const { tracker } = setup(fakeApi({ foundersPlacesLeft }));
      await flush();
      expect(screen.getAllByRole('radio')).toHaveLength(1);
      expect(screen.getByRole('button', { name: 'Start my free month' })).toBeTruthy();
      expect(tracker.track).toHaveBeenCalledWith('onboarding_plan_viewed', { spots_left: why === 'no places are left' ? 0 : null });
    });
  }

  it('the last place went first: the free month, said on the next screen (edge case)', async () => {
    const choosePlan = vi.fn().mockResolvedValue({ ok: true, data: { track: 'standard', places_left: 0, full: true } });
    const { tracker } = setup(fakeApi({ choosePlan }));
    await flush();
    fireEvent.click(card('Up to 6 months free'));
    fireEvent.click(screen.getByRole('button', { name: "Join the Founders' circle" }));
    await flush();
    expect(advance).toHaveBeenCalledWith('plan');
    expect(tracker.track).toHaveBeenCalledWith('onboarding_plan_chosen', { track: 'standard', spots_left: 37 });
    expect(tracker.track).toHaveBeenCalledWith('founders_join_full', {});
    expect(tracker.track).not.toHaveBeenCalledWith('founders_joined', expect.anything());
    expect(screen.getByText("The Founders' circle just filled up. You're on the free month.")).toBeTruthy();
  });

  it('a family already in the circle sees it picked, without the places (back on the step)', async () => {
    setup(fakeApi(), { ...martin, founders_joined_at: '2026-12-01T10:00:00Z' });
    await flush();
    expect(card('Up to 6 months free').getAttribute('aria-checked')).toBe('true');
    expect(screen.queryByText(/places left/)).toBeNull();
  });

  it('a failed save stays on the step and says so', async () => {
    const choosePlan = vi.fn().mockResolvedValue({ ok: false, error: 'failed' });
    setup(fakeApi({ choosePlan }));
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Start my free month' }));
    await flush();
    expect(advance).not.toHaveBeenCalled();
    expect(screen.getByText("Couldn't save. Check your connection and try again.")).toBeTruthy();
  });

  it('a retry after the next step failed to open moves on without saving or counting twice', async () => {
    const { api, tracker } = setup();
    advance.mockResolvedValueOnce(false);
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Start my free month' }));
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Start my free month' }));
    await flush();
    expect(api.choosePlan).toHaveBeenCalledTimes(1);
    expect(tracker.track.mock.calls.filter(([e]) => e === 'onboarding_plan_chosen')).toHaveLength(1);
    expect(advance).toHaveBeenCalledTimes(2);
  });
});
