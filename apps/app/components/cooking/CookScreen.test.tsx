// Spec 012: cooking mode. US1 (Next, swipe, segments), US2 (the dark timer in the step and the
// pill), US3 (the screen stays on), the edge cases (Finish, the recipe page's servings and
// variants) and the events. Scrolling itself is in use-step-scroll.test.ts.
import { NO_RECIPE_OVERRIDES } from '@cocon/schemas';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { quiche, quicheIds } from '@cocon/schemas/quiche.fixture';
import type { RecipeDetail } from '../../lib/recipe';
import type { ChoiceStorage } from '../../lib/recipe-choices';
import { defaultCooking } from '../../lib/recipe-view';
import { SERVINGS_SETTLE_MS } from '../recipes/Servings';
import { TimersProvider } from '../../lib/timer-store';
import { forgetVisitUnits } from '../../lib/visit-units';
import { fakeTracker, gabriel } from '../../test/fakes';
import { expectAccessible } from '../../test/axe';

// Spec 065: the window's width, for the sheets' presentation (390 unless a test widens it).
const dims = vi.hoisted(() => ({ width: 390, height: 844 }));
vi.mock('react-native', async (actual) => ({ ...(await actual<typeof import('react-native')>()), useWindowDimensions: () => ({ ...dims, scale: 2, fontScale: 1 }) }));
afterEach(() => {
  dims.width = 390;
  dims.height = 844;
});


const keepAwake = vi.hoisted(() => ({
  isAvailableAsync: vi.fn(async () => true),
  activateKeepAwakeAsync: vi.fn(async () => undefined),
  deactivateKeepAwake: vi.fn(async () => undefined),
}));
vi.mock('expo-keep-awake', () => keepAwake);

const { CookScreen } = await import('./CookScreen');
type CookScreenProps = Parameters<typeof CookScreen>[0];

const T0 = 1_760_000_000_000;
const detail: RecipeDetail = {
  id: 'c0c0e000-0000-4000-8000-000000000001',
  name: 'Leek & bacon quiche',
  description: null,
  serves: 6,
  total_minutes: 70,
  prep_minutes: null,
  source_text: null,
  followed_from: null, followed_maker: null, saved_from: null,
  cuisine: 'french',
  best_months: [],
  photo_path: null,
  base_name: null,
  created_by: gabriel.user_id,
  source: 'app',
  deleted_at: null,
  deleted_by: null,
  overrides: NO_RECIPE_OVERRIDES,
  ingredients: quiche.ingredients,
  steps: quiche.steps,
  variants: quiche.variants,
  facts: {},
};
const STEPS = quiche.steps.length;

function memoryStorage(initial: Record<string, string> = {}): ChoiceStorage {
  const data = new Map(Object.entries(initial));
  return { getItem: async (k: string) => data.get(k) ?? null, setItem: async (k: string, v: string) => void data.set(k, v) };
}

const settle = () =>
  act(async () => {
    for (let i = 0; i < 5; i++) await Promise.resolve();
  });

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(T0);
  keepAwake.isAvailableAsync.mockResolvedValue(true);
  // jsdom has no scrolling.
  Element.prototype.scrollTo = vi.fn();
  Element.prototype.scroll = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.useRealTimers();
});

async function setup(props: Partial<CookScreenProps> = {}) {
  const tracker = fakeTracker();
  const onClose = vi.fn();
  const onOpenTimers = vi.fn();
  const onDone = vi.fn();
  const timerStorage = memoryStorage();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <TimersProvider userId={gabriel.user_id} storage={timerStorage} tracker={tracker}>
      {children}
    </TimersProvider>
  );
  const element = () => (
    <CookScreen
      recipe={detail}
      userId={gabriel.user_id}
      storage={memoryStorage()}
      tracker={tracker}
      onClose={onClose}
      onOpenTimers={onOpenTimers}
      onScaleByIngredient={vi.fn()}
      onConvert={vi.fn()}
      onEditStep={vi.fn()}
      onDone={onDone}
      {...props}
    />
  );
  const utils = render(element(), { wrapper });
  await settle();
  // The window changed size: draw again (the mocked useWindowDimensions doesn't subscribe).
  const redraw = async () => {
    utils.rerender(element());
    await settle();
  };
  return { ...utils, tracker, onClose, onOpenTimers, onDone, redraw };
}

const section = (i: number) => screen.getByTestId(`cook-step-${i}`);
const isCurrent = (i: number) => section(i).getAttribute('aria-current') === 'step';
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

describe('Cooking mode (spec 012)', () => {
  it('opens at step 1 with the header, every step and "Bon appétit!", and sends cooking_started', async () => {
    const { tracker } = await setup();
    // The header's round ✕ (spec 050), and Back reads Back even on the first step (spec 051).
    expect(screen.getByRole('button', { name: 'Leave cooking mode, stays in progress' })).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Back' })).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Cooking options' })).toBeTruthy();
    expect(screen.getByText(`Step 1 of ${STEPS}`)).toBeTruthy();
    expect(screen.getByText('Serves 6 · swipe up for next')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'Blind bake' })).toBeTruthy();
    expect(screen.getByText('Bon appétit! Tap Done cooking to log it.')).toBeTruthy();
    expect(isCurrent(0)).toBe(true);
    expect(isCurrent(1)).toBe(false);
    expect(tracker.track).toHaveBeenCalledWith('cooking_started', { step_count: STEPS });
    expect(tracker.track).toHaveBeenCalledTimes(1);
    // Spec 030 SC-001.
    await expectAccessible();
  });

  it('US1 › 1: "Next step" moves to step 2 and dims the others', async () => {
    await setup();
    press('Next step');
    expect(screen.getByText(`Step 2 of ${STEPS}`)).toBeTruthy();
    expect(isCurrent(1)).toBe(true);
    expect(isCurrent(0)).toBe(false);
    press('Back');
    expect(isCurrent(0)).toBe(true);
  });

  it('US1 › 3: tapping the 5th segment jumps to step 5', async () => {
    await setup();
    press(/^Go to step 5/);
    expect(screen.getByText(`Step 5 of ${STEPS}`)).toBeTruthy();
    expect(isCurrent(4)).toBe(true);
    expect(screen.getByRole('button', { name: `Go to step 5: ${(quiche.steps[4]?.name ?? '')}` })).toBeTruthy();
  });

  it('US2: a timed step has the dark timer; starting it shows the pill (at the bottom, spec 066)', async () => {
    const { tracker } = await setup();
    const blind = section(1);
    expect(within(blind).getByText('Blind bake timer')).toBeTruthy();
    expect(within(blind).getByRole('timer').textContent).toBe('12:00');

    fireEvent.click(within(blind).getByRole('button', { name: 'One minute more' }));
    expect(within(blind).getByRole('timer').textContent).toBe('13:00');
    fireEvent.click(within(blind).getByRole('button', { name: 'Start timer' }));
    expect(tracker.track).toHaveBeenCalledWith('step_timer_started', { step_index: 1 });
    expect(within(blind).getByRole('button', { name: 'Pause' })).toBeTruthy();
    expect(screen.getByRole('link', { name: '1 timer running. Open timers' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Cooking options' })).toBeTruthy();

    fireEvent.click(within(blind).getByRole('button', { name: 'Pause' }));
    expect(within(blind).getByRole('button', { name: 'Resume' })).toBeTruthy();
    // A paused timer isn't shown in the pill (TimerPill README).
    expect(screen.queryByRole('link', { name: /Open timers/ })).toBeNull();
  });

  it('US3: keeps the screen on while open and lets it lock after', async () => {
    const { unmount } = await setup();
    expect(keepAwake.activateKeepAwakeAsync).toHaveBeenCalledTimes(1);
    unmount();
    await settle();
    expect(keepAwake.deactivateKeepAwake).toHaveBeenCalledTimes(1);
  });

  it('US3: the options have no "Screen stays on" switch; "Keep screen on" (spec 027) decides', async () => {
    await setup({ cooking: { ...defaultCooking, keepAwake: false } });
    expect(keepAwake.activateKeepAwakeAsync).not.toHaveBeenCalled();
    press('Cooking options');
    expect(screen.queryByRole('switch', { name: 'Screen stays on' })).toBeNull();
  });

  it('Scaling: the servings stepper changes the steps at once, sends servings_changed once settled and tells the cook', async () => {
    const onCookChoices = vi.fn();
    const onScaleByIngredient = vi.fn();
    const { tracker } = await setup({ onCookChoices, onScaleByIngredient });
    press('Cooking options');
    expect(screen.getByRole('heading', { name: 'Scaling' })).toBeTruthy();
    press('More servings');
    await settle();
    expect(screen.getByText('Serves 7 · swipe up for next')).toBeTruthy();
    act(() => vi.advanceTimersByTime(SERVINGS_SETTLE_MS));
    expect(tracker.track).toHaveBeenCalledWith('servings_changed', { from: 6, to: 7 });
    expect(onCookChoices).toHaveBeenCalledWith({ servings: 7, variant_id: null });
    fireEvent.click(screen.getByRole('link', { name: 'Scale by an ingredient' }));
    expect(onScaleByIngredient).toHaveBeenCalledOnce();
  });

  it('Scaling: a scale by an ingredient shows with Reset, which goes back to the servings', async () => {
    const storage = memoryStorage({
      [`cocon.recipe.${gabriel.user_id}.${detail.id}`]: JSON.stringify({ servings: 6, version: null, options: [], scaledBy: { ingredientId: quicheIds.lardons, amount: 250, unit: 'g' } }),
    });
    await setup({ storage });
    press('Cooking options');
    expect(screen.getByText(/^Scaled by /)).toBeTruthy();
    press(/^Reset the scale by/);
    await settle();
    expect(screen.getByText('Serves 6 · swipe up for next')).toBeTruthy();
  });

  it('the options sheet has the recipe page\'s "…" options: Imperial changes the steps at once, for this visit only (spec 051)', async () => {
    const storage = memoryStorage();
    const onConvert = vi.fn();
    const { tracker } = await setup({ storage, onConvert });
    press('Cooking options');
    expect(screen.getByRole('switch', { name: "I'm using a kitchen scale" })).toBeTruthy();
    press('Imperial');
    expect(within(section(0)).getByText(/350 °F \(180 °C\)/)).toBeTruthy();
    expect(tracker.track).toHaveBeenCalledWith('units_toggled', { system: 'imperial', presentation: 'sheet' });
    expect(JSON.parse((await storage.getItem(`cocon.recipe.${gabriel.user_id}.${detail.id}`)) ?? '{}').system ?? null).toBeNull();
    forgetVisitUnits(detail.id);
    fireEvent.click(screen.getByRole('link', { name: 'Unit converter' }));
    expect(onConvert).toHaveBeenCalledOnce();
    expect(screen.queryByRole('switch', { name: 'Screen stays on' })).toBeNull();
  });

  it('"Edit step {n}" in the options opens the recipe form at the current step and closes the sheet', async () => {
    const onEditStep = vi.fn();
    await setup({ onEditStep });
    press('Next step');
    press('Cooking options');
    fireEvent.click(screen.getByRole('link', { name: 'Edit step 2' }));
    expect(onEditStep).toHaveBeenCalledWith({ step: detail.steps[1]?.id });
    expect(screen.queryByRole('switch', { name: 'Screen stays on' })).toBeNull();
  });

  it('L21: "Keep screen on" arriving after the recipe (the family\'s settings load) is followed', async () => {
    keepAwake.isAvailableAsync.mockResolvedValue(true);
    const { rerender, onClose, onOpenTimers } = await setup();
    rerender(
      <CookScreen
        recipe={detail}
        userId={gabriel.user_id}
        storage={memoryStorage()}
        tracker={fakeTracker()}
        onClose={onClose}
        onOpenTimers={onOpenTimers}
        onScaleByIngredient={vi.fn()}
        onConvert={vi.fn()}
        onEditStep={vi.fn()}
        onDone={vi.fn()}
        cooking={{ ...defaultCooking, keepAwake: false }}
      />,
    );
    await settle();
    expect(keepAwake.deactivateKeepAwake).toHaveBeenCalled();
  });

  it('027 US1: with the thermometer off, the steps have no temperature check', async () => {
    await setup();
    expect(screen.queryAllByText(/the center should reach 71 °C/).length).toBeGreaterThan(0);
    cleanup();
    await setup({ cooking: { ...defaultCooking, thermometer: false } });
    expect(screen.queryAllByText(/the center should reach/)).toHaveLength(0);
  });

  it('027 US3: a recipe set to Imperial cooks in imperial, without touching the toggle', async () => {
    await setup({ cooking: { ...defaultCooking, system: 'imperial' } });
    expect(within(section(0)).getByText(/350 °F \(180 °C\)/)).toBeTruthy();
  });

  it('Back on the first step leaves cooking mode, like ✕ (the cook stays in progress)', async () => {
    const { tracker, onClose } = await setup();
    press('Back');
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(tracker.track).toHaveBeenCalledWith('cooking_exited', { at_step: 1, step_count: STEPS });
    expect(screen.queryByRole('button', { name: 'Exit' })).toBeNull();
  });

  it('051 US1.5: the last step reads "Done cooking", which logs the cook instead of closing', async () => {
    const { onClose, onDone } = await setup();
    press(new RegExp(`^Go to step ${STEPS}`));
    expect(screen.queryByRole('button', { name: 'Next step' })).toBeNull();
    press('Done cooking');
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('051 US1.3: a resumed cook opens at its step with its servings and version, and reports each step', async () => {
    const onStep = vi.fn();
    await setup({ session: { current_step: 2, servings: 4, variant_id: quicheIds.vegetarian }, onStep });
    expect(screen.getByText(/^Step 3 of/)).toBeTruthy();
    expect(screen.getByText('Serves 4 · swipe up for next')).toBeTruthy();
    expect(onStep).toHaveBeenLastCalledWith(2);
    press('Next step');
    expect(onStep).toHaveBeenLastCalledWith(3);
  });

  it('a resumed cook keeps a scale by an ingredient from this device when the cook is at it (7½ → 8)', async () => {
    const stored = { servings: 6, version: null, options: [], scaledBy: { ingredientId: quicheIds.lardons, amount: 250, unit: 'g' } };
    const key = `cocon.recipe.${gabriel.user_id}.${detail.id}`;
    const first = await setup({ storage: memoryStorage({ [key]: JSON.stringify(stored) }), session: { current_step: 0, servings: 8, variant_id: null } });
    expect(screen.getByText('Serves 7½ · swipe up for next')).toBeTruthy();
    first.unmount();
    // Someone changed the cook's servings since: theirs win.
    await setup({ storage: memoryStorage({ [key]: JSON.stringify(stored) }), session: { current_step: 0, servings: 4, variant_id: null } });
    expect(screen.getByText('Serves 4 · swipe up for next')).toBeTruthy();
  });

  it('Exit closes and sends cooking_exited with the step it was on', async () => {
    const { tracker, onClose } = await setup();
    press(/^Go to step 3/);
    press('Leave cooking mode, stays in progress');
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(tracker.track).toHaveBeenCalledWith('cooking_exited', { at_step: 3, step_count: STEPS });
  });

  it("uses the recipe page's servings and variants on this device", async () => {
    const storage = memoryStorage({
      [`cocon.recipe.${gabriel.user_id}.${detail.id}`]: JSON.stringify({ servings: 9, version: null, options: [quicheIds.dough] }),
    });
    await setup({ storage });
    // "Make my own dough" adds a step first.
    expect(screen.getByText(`Step 1 of ${STEPS + 1}`)).toBeTruthy();
    expect(screen.getByText('Serves 9 · swipe up for next')).toBeTruthy();
    expect(within(section(0)).getByRole('heading', { level: 2, name: 'Make the dough' })).toBeTruthy();
    // Amounts are scaled: 200 g flour for 6 is 300 g for 9.
    expect(within(section(0)).getByText(/300 g flour/i)).toBeTruthy();
  });

  it("032-later L22: uses the recipe page's units, kitchen scale and scale by an ingredient too", async () => {
    const storage = memoryStorage({
      [`cocon.recipe.${gabriel.user_id}.${detail.id}`]: JSON.stringify({
        servings: 6,
        version: null,
        options: [],
        kitchenScale: false,
        scaledBy: { ingredientId: quicheIds.lardons, amount: 250, unit: 'g' },
      }),
    });
    // Units follow the recipe's setting (spec 051 FR-013).
    await setup({ storage, cooking: { ...defaultCooking, system: 'imperial' } });
    expect(screen.getByText('Serves 7½ · swipe up for next')).toBeTruthy();
    // Imperial and ×1.25: the oven reads °F first, and leeks drop their weight with no scale.
    expect(within(section(0)).getByText(/350 °F \(180 °C\)/)).toBeTruthy();
    expect(within(section(2)).getByText(/2½ leeks/)).toBeTruthy();
    expect(within(section(2)).queryByText(/\(375 g\)/)).toBeNull();
    expect(within(section(2)).getByText(/8.8 oz bacon lardons/)).toBeTruthy();
  });

  it('opens at a given step (a step timer\'s "Go to step"), or step 1 when it is gone', async () => {
    await setup({ stepId: (quiche.steps[3]?.id ?? '') });
    expect(screen.getByText(`Step 4 of ${STEPS}`)).toBeTruthy();
    cleanup();
    await setup({ stepId: 'gone' });
    expect(screen.getByText(`Step 1 of ${STEPS}`)).toBeTruthy();
  });

  it('shows loading, then the error with Try again; Exit still works', async () => {
    const onRetry = vi.fn();
    await setup({ recipe: undefined });
    expect(screen.getByRole('progressbar', { name: 'Loading recipe' })).toBeTruthy();
    cleanup();
    const { onClose } = await setup({ recipe: null, failed: true, onRetry });
    expect(screen.getByText("We couldn't open this recipe.")).toBeTruthy();
    press('Try again');
    expect(onRetry).toHaveBeenCalled();
    press('Leave cooking mode, stays in progress');
    expect(onClose).toHaveBeenCalled();
  });

  it('leaving another way (system or browser back) still sends cooking_exited, once', async () => {
    const first = await setup();
    press(/^Go to step 2/);
    first.unmount();
    expect(first.tracker.track).toHaveBeenCalledWith('cooking_exited', { at_step: 2, step_count: STEPS });

    const second = await setup();
    press('Leave cooking mode, stays in progress');
    second.unmount();
    expect(second.tracker.track.mock.calls.filter(([e]) => e === 'cooking_exited')).toHaveLength(1);
  });

  it('a recipe with no steps closes straight back, once', async () => {
    const { onClose, rerender } = await setup({ recipe: { ...detail, steps: [], variants: [] } });
    rerender(
      <CookScreen
        recipe={{ ...detail, steps: [], variants: [] }}
        userId={gabriel.user_id}
        storage={memoryStorage()}
        tracker={fakeTracker()}
        onClose={vi.fn()}
        onOpenTimers={vi.fn()}
        onScaleByIngredient={vi.fn()}
        onConvert={vi.fn()}
        onEditStep={vi.fn()}
        onDone={vi.fn()}
      />,
    );
    await settle();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('a deleted recipe shows that it could not be opened', async () => {
    await setup({ recipe: { ...detail, deleted_at: '2026-10-20T10:00:00Z' }, onRetry: vi.fn() });
    expect(screen.getByText("We couldn't open this recipe.")).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(screen.queryByText('Bon appétit!')).toBeNull();
  });
});

describe('Timers in cooking mode (spec 062)', () => {
  it('the round timer button, left of the options, opens every timer and the quick ones; a quick timer starts there', async () => {
    const { tracker } = await setup();
    const timersButton = screen.getByRole('button', { name: 'Timers' });
    const options = screen.getByRole('button', { name: 'Cooking options' });
    expect(timersButton.compareDocumentPosition(options) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    press('Timers');
    expect(tracker.track).toHaveBeenCalledWith('cook_timers_opened', { timer_count: 0, presentation: 'sheet' });
    const sheet = screen.getByRole('dialog', { name: 'Timers' });
    expect(within(sheet).getByText('No timers running. Start one from any recipe step.')).toBeTruthy();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Start a 5 min kitchen timer' }));
    expect(within(sheet).getByText('Kitchen timer')).toBeTruthy();
    expect(within(sheet).getByRole('button', { name: 'Pause: Kitchen timer' })).toBeTruthy();
    // A kitchen timer has no step to go to.
    expect(within(sheet).queryByRole('button', { name: /^Go to step:/ })).toBeNull();
    // On the backdrop, outside the sheet itself.
    expect(screen.getByRole('button', { name: 'Close timers' })).toBeTruthy();
    await expectAccessible(sheet);
    // Done: "Add 1 more minute" runs it again, Dismiss takes it away.
    await act(async () => void vi.advanceTimersByTime(5 * 60 * 1000 + 500));
    fireEvent.click(within(sheet).getByRole('button', { name: 'Add 1 more minute: Kitchen timer' }));
    expect(within(sheet).getByRole('button', { name: 'Pause: Kitchen timer' })).toBeTruthy();
    await act(async () => void vi.advanceTimersByTime(60 * 1000 + 500));
    fireEvent.click(within(sheet).getByRole('button', { name: 'Dismiss: Kitchen timer' }));
    expect(within(sheet).queryByText('Kitchen timer')).toBeNull();
  });

  it('a timer of this recipe goes to its step, closing the sheet', async () => {
    await setup();
    fireEvent.click(within(section(1)).getByRole('button', { name: 'Start timer' }));
    press('Timers');
    const sheet = screen.getByRole('dialog', { name: 'Timers' });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Go to step: Blind bake' }));
    expect(screen.queryByRole('dialog', { name: 'Timers' })).toBeNull();
    expect(isCurrent(1)).toBe(true);
  });
});

describe('Cooking settings on larger screens (spec 065)', () => {
  it('opens as a popover under the Settings button, which shows honey while it is open; its events say so', async () => {
    dims.width = 820;
    dims.height = 1180;
    const { tracker } = await setup();
    press('Cooking options');
    await act(async () => vi.advanceTimersByTime(10));
    expect(screen.getByRole('dialog', { name: 'Cooking options' }).dataset.testid).toBe('sheet-popover');
    expect(screen.getByRole('button', { name: 'Cooking options', hidden: true }).getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(screen.getByRole('switch', { name: "I'm using a kitchen scale" }));
    await settle();
    expect(tracker.track).toHaveBeenCalledWith('kitchen_scale_toggled', { on: false, presentation: 'popover' });
    // An outside tap closes it; the button goes back to white.
    press('Close cooking options');
    expect(screen.queryByRole('dialog', { name: 'Cooking options' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Cooking options' }).getAttribute('aria-expanded')).toBe('false');
  });

  it('stays a bottom sheet on the phone, the button unchanged', async () => {
    await setup();
    press('Cooking options');
    await act(async () => vi.advanceTimersByTime(10));
    expect(screen.getByRole('dialog', { name: 'Cooking options' }).dataset.testid).toBe('sheet');
    expect(screen.getByRole('button', { name: 'Cooking options', hidden: true }).getAttribute('aria-expanded')).toBe('false');
  });
});

describe('Cooking mode on larger screens (spec 066)', () => {
  const wide = (width: number, height: number) => {
    dims.width = width;
    dims.height = height;
  };
  const panel = () => screen.getByRole('region', { name: 'Timers' });
  const stepList = () => screen.getByRole('navigation', { name: 'All steps' });
  const follows = (a: Node, b: Node) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

  it('FR-001 / SC-003: on the phone the pill floats above Back / Next, not in the header; Timers and Settings stay', async () => {
    await setup();
    fireEvent.click(within(section(1)).getByRole('button', { name: 'Start timer' }));
    const pill = screen.getByRole('link', { name: '1 timer running. Open timers' });
    // After the steps and before Back / Next: in the no-height slot over the steps' bottom edge.
    expect(follows(screen.getByText('Bon appétit! Tap Done cooking to log it.'), pill)).toBe(true);
    expect(follows(pill, screen.getByRole('button', { name: 'Back' }))).toBe(true);
    expect(screen.getByTestId('cook-pill').contains(pill)).toBe(true);
    expect(follows(screen.getByRole('button', { name: 'Cooking options' }), pill)).toBe(true);
    expect(screen.getByRole('button', { name: 'Timers' })).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Timers' })).toBeNull();
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
  });

  it('FR-002: from 600 the header names the recipe, and the timers panel replaces the Timers button and the pill', async () => {
    wide(820, 1180);
    await setup();
    expect(screen.getByRole('heading', { level: 1, name: 'Leek & bacon quiche' })).toBeTruthy();
    expect(screen.getByText('Serves 6 · Classic')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Timers' })).toBeNull();
    expect(within(panel()).getByRole('heading', { level: 2, name: 'Timers' })).toBeTruthy();
    expect(within(panel()).getByText('0 running · 0 total')).toBeTruthy();
    expect(within(panel()).getByText("Timers keep running when you leave the recipe. You'll hear a chime when one ends.")).toBeTruthy();
    // The bars stay at medium.
    expect(screen.getByRole('button', { name: 'Go to step 3: Cook the filling' })).toBeTruthy();
    fireEvent.click(within(section(1)).getByRole('button', { name: 'Start timer' }));
    expect(screen.queryByRole('link', { name: /Open timers/ })).toBeNull();
    await expectAccessible();
  });

  it('SC-001: a step timer started at 820 shows in the step and the panel at once; pausing in either updates both', async () => {
    wide(820, 1180);
    await setup();
    const blind = section(1);
    fireEvent.click(within(blind).getByRole('button', { name: 'Start timer' }));
    expect(within(panel()).getByRole('button', { name: 'Pause: Blind bake' })).toBeTruthy();
    expect(within(panel()).getByText('1 running · 1 total')).toBeTruthy();
    fireEvent.click(within(panel()).getByRole('button', { name: 'Pause: Blind bake' }));
    expect(within(blind).getByRole('button', { name: 'Resume' })).toBeTruthy();
    fireEvent.click(within(blind).getByRole('button', { name: 'Resume' }));
    expect(within(panel()).getByRole('button', { name: 'Pause: Blind bake' })).toBeTruthy();
    // Its "Go to step" scrolls here.
    fireEvent.click(within(panel()).getByRole('button', { name: 'Go to step: Blind bake' }));
    expect(isCurrent(1)).toBe(true);
  });

  it('FR-005: a quick timer from the panel starts at once, as on the Timers screen, sent as quick_panel', async () => {
    wide(820, 1180);
    const { tracker } = await setup();
    expect(within(panel()).getByRole('group', { name: 'Quick timer' })).toBeTruthy();
    fireEvent.click(within(panel()).getByRole('button', { name: 'Start a 5 min kitchen timer' }));
    expect(within(panel()).getByRole('button', { name: 'Pause: Kitchen timer' })).toBeTruthy();
    expect(tracker.track).toHaveBeenCalledWith('timer_started', { from: 'quick_panel', minutes: 5 });
  });

  it('a bar tap sends cook_step_jump from the bars; Next does not', async () => {
    wide(820, 1180);
    const { tracker } = await setup();
    press('Next step');
    press('Go to step 4: Mix the custard');
    expect(isCurrent(3)).toBe(true);
    expect(tracker.track).toHaveBeenCalledWith('cook_step_jump', { source: 'bars', from: 2, to: 4 });
    expect(tracker.track.mock.calls.filter(([e]) => e === 'cook_step_jump')).toHaveLength(1);
  });

  // The smooth scroll itself and its 700 ms pause: use-step-scroll.test.ts (jsdom has no layout).
  it('FR-003 / SC-002: from 960 the step list replaces the bars and their line; tapping step 5 makes it current at once', async () => {
    wide(1180, 820);
    const { tracker } = await setup();
    // Only the list's rows go to a step: no bars.
    expect(screen.getAllByRole('button', { name: /^Go to step 3/ })).toEqual([within(stepList()).getByRole('button', { name: 'Go to step 3: Cook the filling, timer 08:00' })]);
    // Its heading says where you are, in place of "Step 1 of N" (2026-11-21).
    expect(screen.queryByText(`Step 1 of ${STEPS}`)).toBeNull();
    expect(within(stepList()).getByText(`All steps · 1 of ${STEPS}`)).toBeTruthy();
    expect(within(stepList()).getByRole('button', { name: 'Go to step 1: Preheat and line' }).getAttribute('aria-current')).toBe('step');
    // A step timer shows its time in its row before it starts, then what's left once it runs.
    const row2 = () => within(stepList()).getByRole('button', { name: /^Go to step 2: Blind bake, timer / });
    expect(row2().getAttribute('aria-label')).toBe('Go to step 2: Blind bake, timer 12:00');
    fireEvent.click(within(section(1)).getByRole('button', { name: 'Start timer' }));
    expect(row2().getAttribute('aria-label')).toBe('Go to step 2: Blind bake, timer 12:00');
    await act(async () => void vi.advanceTimersByTime(2000));
    expect(row2().getAttribute('aria-label')).toBe('Go to step 2: Blind bake, timer 11:58');

    fireEvent.click(within(stepList()).getByRole('button', { name: 'Go to step 5: Bake, timer 35:00' }));
    expect(isCurrent(4)).toBe(true);
    expect(within(stepList()).getByText(`All steps · 5 of ${STEPS}`)).toBeTruthy();
    expect(within(stepList()).getByRole('button', { name: 'Go to step 5: Bake, timer 35:00' }).getAttribute('aria-current')).toBe('step');
    expect(tracker.track).toHaveBeenCalledWith('cook_step_jump', { source: 'step_list', from: 1, to: 5 });
    await expectAccessible();
  });

  it('FR-004: a step with a photo shows it small beside the title (72, 96 from 600); tapping opens it full screen', async () => {
    const path = 'f/r/bake.jpg';
    const withPhoto = { ...detail, steps: detail.steps.map((s, i) => (i === 4 ? { ...s, photo_path: path } : s)) };
    const { redraw } = await setup({ recipe: withPhoto, photoUrls: { [path]: 'https://photos.test/bake.jpg' } });
    const thumb = () => within(section(4)).getByRole('button', { name: 'See the photo for Bake larger' });
    expect(thumb().style.width).toBe('72px');
    // Only the step that has one.
    expect(within(section(1)).queryByRole('button', { name: /See the photo/ })).toBeNull();
    wide(820, 1180);
    await redraw();
    expect(thumb().style.width).toBe('96px');
    fireEvent.click(thumb());
    expect(screen.getByRole('dialog', { name: 'Photo for Bake' })).toBeTruthy();
    press('Close photo');
    expect(screen.queryByRole('dialog', { name: 'Photo for Bake' })).toBeNull();
  });

  it('FR-007: steps are at least 60 % of the window tall from 600, never under 500', async () => {
    const { redraw } = await setup();
    expect(section(0).style.minHeight).toBe('500px');
    wide(820, 1180);
    await redraw();
    expect(section(0).style.minHeight).toBe('708px');
    wide(1180, 600);
    await redraw();
    expect(section(0).style.minHeight).toBe('500px');
  });

  it('FR-006: Settings shows at every size and opens the cooking settings as a popover from 600', async () => {
    const { redraw } = await setup();
    expect(screen.getByRole('button', { name: 'Cooking options' })).toBeTruthy();
    wide(1180, 820);
    await redraw();
    press('Cooking options');
    await act(async () => vi.advanceTimersByTime(10));
    expect(screen.getByRole('dialog', { name: 'Cooking options' }).dataset.testid).toBe('sheet-popover');
  });

  it('the phone Timers sheet closes when the window widens: the panel shows them instead', async () => {
    const { redraw } = await setup();
    press('Timers');
    await act(async () => vi.advanceTimersByTime(10));
    expect(screen.getByRole('dialog', { name: 'Timers' })).toBeTruthy();
    wide(820, 1180);
    await redraw();
    expect(screen.queryByRole('dialog', { name: 'Timers' })).toBeNull();
    expect(panel()).toBeTruthy();
  });

  // Scrolling back to the current step as the steps re-lay out: use-step-scroll.test.ts (jsdom has no layout).
  it('FR-008: the step and the timers survive tier changes', async () => {
    const { redraw } = await setup();
    press('Next step');
    press('Next step');
    fireEvent.click(within(section(2)).getByRole('button', { name: 'Start timer' }));
    wide(1180, 820);
    await redraw();
    expect(isCurrent(2)).toBe(true);
    expect(within(stepList()).getByRole('button', { name: /^Go to step 3: Cook the filling, timer/ }).getAttribute('aria-current')).toBe('step');
    expect(within(section(2)).getByRole('button', { name: 'Pause' })).toBeTruthy();
    wide(390, 844);
    await redraw();
    expect(isCurrent(2)).toBe(true);
    expect(screen.getByText(`Step 3 of ${STEPS}`)).toBeTruthy();
    expect(within(section(2)).getByRole('button', { name: 'Pause' })).toBeTruthy();
  });
});
