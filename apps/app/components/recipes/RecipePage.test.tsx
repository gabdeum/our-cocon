// Spec 008: the recipe page. US1 (servings 6 → 9 at once), US2 (Vegetarian, "Make my own dough"),
// US3 (tabs), FR-006 (choices remembered on this device), the edge cases and the events.
import { NO_RECIPE_OVERRIDES } from '@cocon/schemas';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { onlineManager } from '@tanstack/react-query';
import { quiche, quicheIds } from '@cocon/schemas/quiche.fixture';
import { format, scale } from '@cocon/quantity';
import { RecipePage, SERVINGS_SETTLE_MS, type RecipePageProps } from './RecipePage';
import type { RecipeDetail } from '../../lib/recipe';
import type { ChoiceStorage } from '../../lib/recipe-choices';
import { defaultCooking, defaultFormat } from '../../lib/recipe-view';
import { alex, fakeTracker, gabriel } from '../../test/fakes';
import { TimersProvider } from '../../lib/timer-store';
import { expectAccessible } from '../../test/axe';

beforeEach(() => {
  vi.useFakeTimers();
  onlineManager.setOnline(true);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const detail: RecipeDetail = {
  id: 'c0c0e000-0000-4000-8000-000000000001',
  name: 'Leek & bacon quiche',
  description: 'Silky custard, sweet leeks and a crisp, buttery crust.',
  serves: 6,
  total_minutes: 70,
  prep_minutes: null,
  source_text: null,
  followed_from: null, followed_maker: null, saved_from: null,
  cuisine: 'french',
  best_months: [10, 11, 12, 1, 2, 3],
  photo_path: null,
  base_name: null,
  created_by: gabriel.user_id,
  source: 'claude',
  deleted_at: null,
  deleted_by: null,
  overrides: NO_RECIPE_OVERRIDES,
  ingredients: quiche.ingredients,
  steps: quiche.steps,
  variants: quiche.variants,
  facts: {},
};

function memoryStorage(initial: Record<string, string> = {}): ChoiceStorage & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: vi.fn(async (k: string) => data.get(k) ?? null),
    setItem: vi.fn(async (k: string, v: string) => void data.set(k, v)),
  };
}

const settle = () =>
  act(async () => {
    for (let i = 0; i < 5; i++) await Promise.resolve();
  });

async function setup(props: Partial<RecipePageProps> = {}) {
  const tracker = fakeTracker();
  const storage = props.storage ?? memoryStorage();
  const onTabChange = vi.fn();
  const onOpenTimers = vi.fn();
  const timerStorage = memoryStorage();
  // Timers are app-wide (spec 010); `wrapper` keeps them across rerenders.
  const wrapper = ({ children }: { children: ReactNode }) => (
    <TimersProvider userId={gabriel.user_id} storage={timerStorage} tracker={tracker}>
      {children}
    </TimersProvider>
  );
  const utils = render(
    <RecipePage
      recipe={detail}
      members={[gabriel, alex]}
      userId={gabriel.user_id}
      tracker={tracker}
      tab="ingredients"
      onTabChange={onTabChange}
      storage={storage}
      onBack={vi.fn()}
      onShare={vi.fn()}
      onEdit={vi.fn()}
      onAddToGroceries={vi.fn()}
      onStart={vi.fn()}
      onCookResume={vi.fn()}
      onCookDone={vi.fn()}
      onCookCancel={vi.fn()}
      now={() => new Date('2026-11-12T19:00:00')}
      onOpenStep={vi.fn()}
      onOpenTimers={onOpenTimers}
      onScaleByIngredient={vi.fn()}
      onConvert={vi.fn()}
      {...props}
    />,
    { wrapper },
  );
  await settle();
  return { ...utils, tracker, storage, onTabChange, onOpenTimers };
}

const rows = () => within(screen.getByRole('list', { name: 'Ingredients' })).getAllByRole('listitem');
const row = (name: string) => rows().find((r) => within(r).queryByText(name));
const tap = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

describe('header (FR-001)', () => {
  it('shows the title, description and chips', async () => {
    await setup();
    expect(screen.getByRole('heading', { level: 1, name: 'Leek & bacon quiche' })).toBeTruthy();
    for (const chip of ['1 h 10', 'French', 'Best Oct – Mar', 'Claude']) expect(screen.getByText(chip)).toBeTruthy();
    for (const label of ['Back to recipes', 'Share recipe', 'Edit recipe']) expect(screen.getByRole('button', { name: label })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Recipe settings' })).toBeNull();
    // Spec 030 SC-001.
    await expectAccessible();
  });

  it('hides an empty time, cuisine Other and all-year months; no photo shows the first letter', async () => {
    await setup({ recipe: { ...detail, total_minutes: null, cuisine: null, best_months: [], variants: [] } });
    expect(screen.queryByText('1 h 10')).toBeNull();
    expect(screen.queryByText(/^Best /)).toBeNull();
    expect(screen.getByText('L')).toBeTruthy();
    expect(screen.queryByText('Version')).toBeNull();
  });
});

describe('US1: cook for more people', () => {
  it('+ three times shows every amount for 9 at once, with no Apply button', async () => {
    const { tracker } = await setup();
    for (let i = 0; i < 3; i++) tap('More servings');
    expect(screen.getByText('9')).toBeTruthy();
    const engine = scale({ serves: 6, ingredients: quiche.ingredients }, { servings: 9 }).ingredients.map((i) => format(i, defaultFormat));
    rows().forEach((r, n) => expect(r.textContent?.startsWith((engine[n] as { amount: string }).amount)).toBe(true));
    expect(row('Bacon lardons')?.textContent).toContain('300 g');
    expect(screen.queryByRole('button', { name: /apply/i })).toBeNull();
    // One event once the stepper settles.
    expect(tracker.track).not.toHaveBeenCalledWith('servings_changed', expect.anything());
    act(() => vi.advanceTimersByTime(SERVINGS_SETTLE_MS));
    expect(tracker.track).toHaveBeenCalledTimes(1);
    expect(tracker.track).toHaveBeenCalledWith('servings_changed', { from: 6, to: 9 });
  });

  it('sends the change when the page closes before the stepper settles', async () => {
    const { tracker, unmount } = await setup();
    tap('More servings');
    unmount();
    expect(tracker.track).toHaveBeenCalledWith('servings_changed', { from: 6, to: 7 });
  });

  it('does nothing past 1 or 16', async () => {
    const storage = memoryStorage({ [`cocon.recipe.${gabriel.user_id}.${detail.id}`]: JSON.stringify({ servings: 16, version: null, options: [] }) });
    await setup({ storage });
    tap('More servings');
    expect(screen.getByText('16')).toBeTruthy();
    for (let i = 0; i < 20; i++) tap('Fewer servings');
    expect(screen.getByText('1')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Fewer servings' }) as HTMLButtonElement).getAttribute('aria-disabled')).toBe('true');
  });
});

describe('US2: pick a version', () => {
  it('spec 017: the base recipe’s pill reads its own name when the family gave one', async () => {
    await setup({ recipe: { ...detail, base_name: 'With bacon' } });
    expect(screen.getByRole('button', { name: 'With bacon' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByRole('button', { name: 'Classic' })).toBeNull();
  });

  it('Vegetarian replaces "Bacon lardons 200 g" with "Mushrooms 250 g" and a Variant tag', async () => {
    const { tracker } = await setup();
    expect(row('Bacon lardons')?.textContent).toContain('200 g');
    expect(screen.getByRole('button', { name: 'Classic' }).getAttribute('aria-pressed')).toBe('true');
    tap('Vegetarian');
    expect(row('Bacon lardons')).toBeUndefined();
    const mushrooms = row('Mushrooms');
    expect(mushrooms?.textContent).toContain('250 g');
    expect(within(mushrooms as HTMLElement).getByText('Variant')).toBeTruthy();
    expect(tracker.track).toHaveBeenCalledWith('variant_selected', { variant_count: 1 });
    tap('Vegetarian');
    expect(tracker.track).toHaveBeenCalledTimes(1);
  });

  it('"Make my own dough" swaps pastry for flour, cold butter and ice water; Steps goes 6 → 7', async () => {
    await setup();
    expect(screen.getByText('Adds 3 ingredients and 1 step. Changes 1 step')).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Steps · 6' })).toBeTruthy();
    fireEvent.click(screen.getByRole('switch', { name: 'Make my own dough' }));
    expect(row('Shortcrust pastry')).toBeUndefined();
    for (const name of ['Flour', 'Cold butter', 'Ice water']) expect(row(name)).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Steps · 7' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Ingredients · 10' })).toBeTruthy();
  });

  it('spec 017 US3: Vegetarian plus "Make my own dough" both apply: Ingredients · 10 / Steps · 7 (the seed Classic has 8)', async () => {
    await setup();
    tap('Vegetarian');
    fireEvent.click(screen.getByRole('switch', { name: 'Make my own dough' }));
    expect(row('Mushrooms')).toBeTruthy();
    expect(row('Flour')).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Ingredients · 10' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Steps · 7' })).toBeTruthy();
  });
});

describe('US3: tabs', () => {
  it('switches to Steps and back', async () => {
    const { onTabChange, rerender } = await setup();
    fireEvent.click(screen.getByRole('tab', { name: 'Steps · 6' }));
    expect(onTabChange).toHaveBeenCalledWith('steps');
    expect(screen.getByRole('tab', { name: 'Ingredients · 8' }).getAttribute('aria-selected')).toBe('true');
    rerender(
      <RecipePage
        recipe={detail}
        members={[gabriel]}
        userId={gabriel.user_id}
        tracker={fakeTracker()}
        tab="steps"
        onTabChange={onTabChange}
        storage={memoryStorage()}
        onBack={vi.fn()}
        onShare={vi.fn()}
        onEdit={vi.fn()}
        onAddToGroceries={vi.fn()}
        onStart={vi.fn()}
        onCookResume={vi.fn()}
        onCookDone={vi.fn()}
        onCookCancel={vi.fn()}
        onOpenStep={vi.fn()}
        onOpenTimers={vi.fn()}
        onScaleByIngredient={vi.fn()}
        onConvert={vi.fn()}
      />,
    );
    await settle();
    expect(screen.queryByRole('list', { name: 'Ingredients' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Start recipe' })).toBeTruthy();
  });
});

describe('FR-006: choices are remembered on this device', () => {
  it('reopens with the servings and variants picked last time', async () => {
    const storage = memoryStorage();
    await setup({ storage });
    tap('More servings');
    tap('Vegetarian');
    cleanup();
    await setup({ storage });
    expect(screen.getByText('7')).toBeTruthy();
    expect(row('Mushrooms')).toBeTruthy();
    expect(storage.data.get(`cocon.recipe.${gabriel.user_id}.${detail.id}`)).toBe(
      JSON.stringify({ servings: 7, version: quicheIds.vegetarian, options: [], system: null, kitchenScale: null, scaledBy: null }),
    );
  });

  it("starts from the recipe as saved for someone else, or when a remembered variant is gone", async () => {
    const storage = memoryStorage({ [`cocon.recipe.${gabriel.user_id}.${detail.id}`]: JSON.stringify({ servings: 4, version: 'deleted', options: [quicheIds.dough] }) });
    await setup({ storage, userId: alex.user_id });
    expect(screen.getByText('6')).toBeTruthy();
    cleanup();
    await setup({ storage });
    expect(screen.getByText('4')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Classic' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('switch', { name: 'Make my own dough' }).getAttribute('aria-checked')).toBe('true');
  });

  it('spec 052: opened from a grocery card, starts at its servings, keeping the variants, without saving them', async () => {
    const key = `cocon.recipe.${gabriel.user_id}.${detail.id}`;
    const saved = JSON.stringify({ servings: 4, version: quicheIds.vegetarian, options: [] });
    const storage = memoryStorage({ [key]: saved });
    await setup({ storage, openAtServings: 8 });
    expect(screen.getByText('8')).toBeTruthy();
    expect(row('Mushrooms')).toBeTruthy();
    expect(storage.data.get(key)).toBe(saved);
  });
});

describe('states', () => {
  it('loading shows a skeleton', async () => {
    await setup({ recipe: undefined });
    expect(screen.getByRole('progressbar', { name: 'Loading recipe' })).toBeTruthy();
  });

  it('a recipe that failed to load says what to do', async () => {
    const onRetry = vi.fn();
    await setup({ recipe: undefined, failed: true, onRetry });
    expect(screen.getByText("We couldn't open this recipe.")).toBeTruthy();
    tap('Try again');
    expect(onRetry).toHaveBeenCalled();
  });

  it('a recipe deleted while open says who deleted it, with a way back', async () => {
    const onBack = vi.fn();
    await setup({ recipe: { ...detail, deleted_at: '2026-10-19T10:00:00Z', deleted_by: alex.user_id }, onBack });
    expect(screen.getByText('This recipe was deleted by Alex.')).toBeTruthy();
    const backs = screen.getAllByRole('button', { name: 'Back to recipes' });
    fireEvent.click(backs[backs.length - 1] as HTMLElement);
    expect(onBack).toHaveBeenCalled();
  });

  it('"…" turns honey and is announced as expanded', async () => {
    await setup();
    tap('More options');
    expect(screen.getByRole('button', { name: 'More options' }).getAttribute('aria-expanded')).toBe('true');
  });
});

// Spec 013: the "…" panel.
describe('More options (spec 013)', () => {
  const choiceKey = `cocon.recipe.${gabriel.user_id}.${detail.id}`;
  /** Gruyère with a cup weight, so it can read in cups. */
  const withDensity: RecipeDetail = {
    ...detail,
    ingredients: quiche.ingredients.map((i) => (i.name === 'Gruyère' ? { ...i, catalog_key: 'gruyere' } : i)),
    facts: { gruyere: { density_g_per_ml: 0.55 } },
  };
  const saved = (storage: ReturnType<typeof memoryStorage>) => JSON.parse(storage.data.get(choiceKey) ?? '{}') as Record<string, unknown>;

  it('FR-001: the panel lists the scale switch, units, and the two sheets, in order', async () => {
    const onScaleByIngredient = vi.fn();
    const onConvert = vi.fn();
    await setup({ onScaleByIngredient, onConvert });
    expect(screen.queryByRole('switch', { name: "I'm using a kitchen scale" })).toBeNull();
    tap('More options');
    expect(screen.getByRole('switch', { name: "I'm using a kitchen scale" }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByText('Showing exact weights, like 100 g')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Metric' }).getAttribute('aria-pressed')).toBe('true');
    const order = ["I'm using a kitchen scale", 'Scale by an ingredient', 'Unit converter', 'Units'].map((t) => screen.getAllByText(t)[0] as Node);
    for (let i = 1; i < order.length; i++) expect((order[i - 1] as Node).compareDocumentPosition(order[i] as Node) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(screen.getByRole('link', { name: 'Scale by an ingredient' }));
    fireEvent.click(screen.getByRole('link', { name: 'Unit converter' }));
    expect(onScaleByIngredient).toHaveBeenCalled();
    expect(onConvert).toHaveBeenCalled();
  });

  it('US1: no scale shows cups and spoons, pieces drop their weight, and the hint changes', async () => {
    const storage = memoryStorage();
    const { tracker } = await setup({ recipe: withDensity, storage });
    expect(row('Gruyère')?.textContent).toContain('100 g');
    expect(row('Leeks')?.textContent).toContain('300 g');
    tap('More options');
    fireEvent.click(screen.getByRole('switch', { name: "I'm using a kitchen scale" }));
    expect(row('Gruyère')?.textContent).toContain('about ¾ cup');
    expect(row('Leeks')?.textContent).not.toContain('300 g');
    expect(screen.getByText('Showing cups and spoons, like about ¾ cup')).toBeTruthy();
    expect(tracker.track).toHaveBeenCalledWith('kitchen_scale_toggled', { on: false });
    expect(saved(storage).kitchenScale).toBe(false);
  });

  it('units: Imperial at once, for this visit only (spec 051: nothing saved, the page forgets it when it closes)', async () => {
    const storage = memoryStorage();
    const { tracker, unmount } = await setup({ storage });
    tap('More options');
    tap('Imperial');
    expect(row('Heavy cream')?.textContent).toContain('1¼ cups');
    expect(row('Bacon lardons')?.textContent).toContain('7.1 oz');
    expect(tracker.track).toHaveBeenCalledWith('units_toggled', { system: 'imperial' });
    expect(saved(storage).system ?? null).toBeNull();
    unmount();
    await setup({ storage });
    expect(row('Bacon lardons')?.textContent).toContain('200 g');
  });

  it('051: your own Imperial opens in imperial; the panel shows it, and tapping it changes nothing', async () => {
    const { tracker } = await setup({ cooking: { ...defaultCooking, system: 'imperial' } });
    expect(row('Bacon lardons')?.textContent).toContain('7.1 oz');
    tap('More options');
    expect(screen.getByRole('button', { name: 'Imperial' }).getAttribute('aria-pressed')).toBe('true');
    tap('Imperial');
    expect(tracker.track).not.toHaveBeenCalledWith('units_toggled', expect.anything());
  });

  it('051: a Metric · Imperial choice saved on this device before no longer counts', async () => {
    const storage = memoryStorage({ [`cocon.recipe.${gabriel.user_id}.${detail.id}`]: JSON.stringify({ servings: 6, version: null, options: [], system: 'imperial' }) });
    await setup({ storage });
    expect(row('Bacon lardons')?.textContent).toContain('200 g');
  });

  it('US2: scaled by lardons, servings read 7½ with a chip; Reset goes back to 6', async () => {
    const storage = memoryStorage({ [choiceKey]: JSON.stringify({ servings: 6, version: null, options: [], scaledBy: { ingredientId: quicheIds.lardons, amount: 250, unit: 'g' } }) });
    await setup({ storage });
    expect(screen.getByText('7½')).toBeTruthy();
    expect(row('Bacon lardons')?.textContent).toContain('250 g');
    expect(screen.getByText('Scaled by bacon lardons')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Reset the scale by bacon lardons' }));
    expect(screen.getByText('6')).toBeTruthy();
    expect(screen.queryByText('Scaled by bacon lardons')).toBeNull();
    expect(saved(storage).scaledBy).toBeNull();
  });

  it('US2: from 7½, + goes to 8 and − to 7, ending the scale', async () => {
    const storage = memoryStorage({ [choiceKey]: JSON.stringify({ servings: 6, version: null, options: [], scaledBy: { ingredientId: quicheIds.lardons, amount: 250, unit: 'g' } }) });
    const { tracker } = await setup({ storage });
    tap('More servings');
    expect(screen.getByText('8')).toBeTruthy();
    expect(screen.queryByText(/Scaled by/)).toBeNull();
    tap('Fewer servings');
    expect(screen.getByText('7')).toBeTruthy();
    // Events count whole servings: 7½ starts as 8.
    act(() => vi.advanceTimersByTime(SERVINGS_SETTLE_MS));
    expect(tracker.track).toHaveBeenCalledWith('servings_changed', { from: 8, to: 7 });
  });

  it('reads the choices again when the page is shown again (back from the scale sheet)', async () => {
    const storage = memoryStorage();
    const { rerender } = await setup({ storage });
    storage.data.set(choiceKey, JSON.stringify({ servings: 6, version: null, options: [], scaledBy: { ingredientId: quicheIds.lardons, amount: 250, unit: 'g' } }));
    rerender(
      <RecipePage
        recipe={detail}
        members={[gabriel]}
        userId={gabriel.user_id}
        tracker={fakeTracker()}
        tab="ingredients"
        onTabChange={vi.fn()}
        storage={storage}
        onBack={vi.fn()}
        onShare={vi.fn()}
        onEdit={vi.fn()}
        onAddToGroceries={vi.fn()}
        onStart={vi.fn()}
        onCookResume={vi.fn()}
        onCookDone={vi.fn()}
        onCookCancel={vi.fn()}
        onOpenStep={vi.fn()}
        onOpenTimers={vi.fn()}
        onScaleByIngredient={vi.fn()}
        onConvert={vi.fn()}
        visit={1}
      />,
    );
    await settle();
    expect(screen.getByText('7½')).toBeTruthy();
  });
});

describe('FR-005: actions', () => {
  it('opens add to groceries, starts the recipe and opens the form (051 FR-012, FR-014)', async () => {
    const onAddToGroceries = vi.fn();
    const onStart = vi.fn();
    const onEdit = vi.fn();
    await setup({ onAddToGroceries, onStart, onEdit });
    tap('Add to groceries');
    tap('Start recipe');
    tap('Edit recipe');
    expect(onAddToGroceries).toHaveBeenCalled();
    expect(onStart).toHaveBeenCalled();
    expect(onEdit).toHaveBeenCalled();
  });
});

// Spec 009: the Steps tab, a quick look that opens cooking mode at a step.
describe('Steps tab (spec 009)', () => {
  const steps = () => within(screen.getByRole('list', { name: 'Steps' })).getAllByRole('listitem');
  const step = (n: number) => screen.getByRole('link', { name: new RegExp(`^Step ${n}: .*Opens in cooking mode$`) });

  it('FR-001: one row per step, in order, with its number, name and the timer length', async () => {
    await setup({ tab: 'steps' });
    expect(steps()).toHaveLength(6);
    expect(steps().map((s) => s.textContent)).toEqual(['1Preheat and line', '2Blind bake12 min', '3Cook the filling8 min', '4Mix the custard', '5Bake35 min', '6Rest10 min']);
    // The details and timers are in cooking mode now.
    expect(screen.queryByRole('button', { name: /Start timer/ })).toBeNull();
    expect(screen.queryByText("Chef's tip")).toBeNull();
    expect(screen.queryByText('−1 / +1 changes a timer by a minute, even while it runs.')).toBeNull();
  });

  it('tapping a step opens cooking mode there', async () => {
    const onOpenStep = vi.fn();
    const { tracker } = await setup({ tab: 'steps', onOpenStep });
    fireEvent.click(step(3));
    expect(onOpenStep).toHaveBeenCalledWith(quiche.steps[2]?.id);
    // Spec 067: which step, never its name (the tier rides on every event).
    expect(tracker.track).toHaveBeenCalledWith('cook_started_from_step', { step: 3 });
  });

  it('067 FR-004: a step says its timer and Variant tag, under the hint', async () => {
    await setup({ tab: 'steps' });
    expect(screen.getByText('Tap a step to open it in cooking mode')).toBeTruthy();
    expect(step(2).getAttribute('aria-label')).toBe('Step 2: Blind bake, 12 min timer. Opens in cooking mode');
    fireEvent.click(screen.getByRole('switch', { name: /Make my own dough/ }));
    await settle();
    expect(step(1).getAttribute('aria-label')).toBe('Step 1: Make the dough, Variant, 30 min timer. Opens in cooking mode');
  });

  it('051 FR-014: the cart and "Start recipe" are side by side in the action bar, on both tabs', async () => {
    await setup({ tab: 'steps' });
    expect(screen.getByRole('button', { name: 'Start recipe' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add to groceries' })).toBeTruthy();
    cleanup();
    await setup();
    expect(screen.getAllByRole('button', { name: 'Add to groceries' })).toHaveLength(1);
    // Below 430 wide the cart is an icon (jsdom is 1024 wide: the label shows).
    expect(screen.getByRole('button', { name: 'Start recipe' }).parentElement).toBe(screen.getByRole('button', { name: 'Add to groceries' }).parentElement);
  });

  it('edge: a variant step is listed and numbering stays continuous', async () => {
    await setup({ tab: 'steps' });
    fireEvent.click(screen.getByRole('switch', { name: /Make my own dough/ }));
    await settle();
    expect(steps()).toHaveLength(7);
    expect(steps()[0]?.textContent).toBe('1Make the doughVariant30 min');
    // A step the variant changes carries the tag too, as in cooking mode.
    expect(steps()[1]?.textContent).toBe('2Preheat and lineVariant');
  });
});

// Spec 067: from 600 the tabs give way to two columns, and the ⋯ to a link opening a popover.
describe('larger screens (spec 067)', () => {
  const wide = { split: false, twoColumn: true, photoHeight: 280 };

  it('FR-001: the phone keeps its tabs', async () => {
    await setup();
    expect(screen.getByRole('tablist', { name: 'Recipe view' })).toBeTruthy();
    expect(screen.queryByRole('list', { name: 'Steps' })).toBeNull();
  });

  it('SC-001 / FR-002: ingredients and steps both show, with no tabs', async () => {
    await setup({ layout: wide });
    expect(screen.queryByRole('tablist')).toBeNull();
    const rows = within(screen.getByRole('list', { name: 'Ingredients' })).getAllByRole('listitem');
    expect(rows.length).toBeGreaterThan(0);
    expect(screen.getByRole('heading', { name: `Ingredients · ${rows.length}` })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Steps · 6' })).toBeTruthy();
    expect(within(screen.getByRole('list', { name: 'Steps' })).getAllByRole('listitem')).toHaveLength(6);
    expect(screen.getByText('Tap a step to open it in cooking mode')).toBeTruthy();
    // Version reads as a column title too (Gabriel, after 067 shipped).
    expect(getComputedStyle(screen.getByRole('heading', { name: 'Version' })).fontSize).toBe('20px');
    // Two equal columns (Gabriel, after 067 shipped).
    expect(getComputedStyle(screen.getByTestId('ingredients-column')).flexGrow).toBe(getComputedStyle(screen.getByTestId('steps-column')).flexGrow);
  });

  it('FR-003: the link under Servings opens the options as a popover', async () => {
    const onScaleByIngredient = vi.fn();
    await setup({ layout: wide, onScaleByIngredient });
    expect(screen.queryByRole('button', { name: 'More options' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'More options · scale, units' }));
    await settle();
    const popover = screen.getByRole('dialog', { name: 'More options' });
    expect(within(popover).getByRole('switch', { name: /kitchen scale/ })).toBeTruthy();
    fireEvent.click(within(popover).getByText('Scale by an ingredient'));
    expect(onScaleByIngredient).toHaveBeenCalled();
    await settle();
    expect(screen.queryByRole('dialog', { name: 'More options' })).toBeNull();
  });

  it('FR-006: the action bar sits on the right, at most 520 wide', async () => {
    await setup({ layout: wide });
    const footer = screen.getByTestId('photo-screen-footer');
    expect(getComputedStyle(footer).maxWidth).toBe('520px');
    expect(getComputedStyle(footer).alignSelf).toBe('flex-end');
  });

  it('FR-005: beside the list there is no back button', async () => {
    await setup({ layout: { split: true, twoColumn: true, photoHeight: 280 }, onBack: undefined });
    expect(screen.queryByRole('button', { name: 'Back to recipes' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Share recipe' })).toBeTruthy();
  });
});

describe('spec 051: cooking in progress, cooked, detail, source', () => {
  const cook = (step: number) => ({
    id: 'c1',
    recipe_id: detail.id,
    started_by: gabriel.user_id,
    started_at: '2026-11-12T18:40:00',
    last_active_at: '2026-11-12T18:55:00',
    current_step: step,
    variant_id: null,
    servings: 6,
    status: 'in_progress' as const,
  });

  it('US1.2: the In progress card under the chips, and the main button reads "Resume · step 3"', async () => {
    const onCookResume = vi.fn();
    const onCookCancel = vi.fn();
    const onCookDone = vi.fn();
    await setup({ cook: cook(2), onCookResume, onCookCancel, onCookDone });
    const card = screen.getByRole('status');
    expect(within(card).getByText('Cooking now · step 3 of 6')).toBeTruthy();
    expect(screen.getByText('Gabriel started at 18:40 · Classic, serves 6')).toBeTruthy();
    tap('Resume · step 3');
    tap('Resume');
    tap('Cancel');
    tap('Done');
    expect(onCookResume).toHaveBeenCalledTimes(2);
    expect(onCookCancel).toHaveBeenCalled();
    expect(onCookDone).toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Start recipe' })).toBeNull();
    await expectAccessible();
  });

  it('US1.5: on the last step the main button reads "Done cooking" and logs it', async () => {
    const onCookDone = vi.fn();
    await setup({ cook: cook(5), onCookDone });
    tap('Done cooking');
    expect(onCookDone).toHaveBeenCalled();
  });

  it('US2: "Cooked 4 times · last by Alex, 3 weeks ago", or "Cooked once · today"', async () => {
    await setup({ cooked: { times: 4, lastBy: alex.user_id, lastAt: '2026-10-22T19:00:00' } });
    expect(screen.getByText('Cooked 4 times · last by Alex, 3 weeks ago')).toBeTruthy();
    cleanup();
    await setup({ cooked: { times: 1, lastBy: gabriel.user_id, lastAt: '2026-11-12T18:00:00' } });
    expect(screen.getByText('Cooked once · today')).toBeTruthy();
  });

  it('US3: "Gruyère · grated" on one line, the detail muted; nothing without one', async () => {
    await setup();
    const gruyere = rows().find((r) => r.textContent?.includes('Gruyère')) as HTMLElement;
    expect(gruyere.textContent).toContain('Gruyère · grated');
    expect(within(gruyere).getByText('· grated')).toBeTruthy();
    expect(row('Heavy cream')?.textContent).not.toContain(' · ');
  });

  it('US6: the Source chip, read in full', async () => {
    await setup({ recipe: { ...detail, source_text: 'La Cuisine de Mamie · p. 48' } });
    expect(screen.getByRole('img', { name: 'Source: La Cuisine de Mamie · p. 48' })).toBeTruthy();
    expect(screen.queryByText(/via/)).toBeNull();
  });
});

describe('A followed recipe (spec 115 FR-013)', () => {
  it('its maker, Save in place of the pencil, Report; Start and Groceries stay', async () => {
    const followed = { onSave: vi.fn(), saving: false, onReport: vi.fn() };
    await setup({ recipe: { ...detail, created_by: null, followed_from: 'x', followed_maker: 'Les Martin', source_text: 'La Cuisine de Mamie' }, followed, onShare: undefined });
    expect(screen.getByLabelText('Made by Les Martin')).toBeTruthy();
    expect(screen.getByLabelText('Source: La Cuisine de Mamie')).toBeTruthy();
    expect(screen.getByText('Save this recipe to change it')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Edit recipe' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Share recipe' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Start recipe' })).toBeTruthy();
    vi.useRealTimers();
    await expectAccessible();
    tap('Save');
    expect(followed.onSave).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByText('Report this recipe'));
    expect(followed.onReport).toHaveBeenCalledOnce();
  });
});
