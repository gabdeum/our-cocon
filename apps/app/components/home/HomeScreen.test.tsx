// Spec 096 (OC-HomeV2): the order (FR-001), the day sentence (FR-003), the quick buttons
// (FR-004, SC-002 of the old H1), Today's plans (FR-005–FR-007, SC-002), the recipe and cooking
// cards (FR-010–FR-013), Latest activity (FR-014), long text (FR-016, SC-004) and two columns from 600.
import { View } from 'react-native';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ActivityEntry } from '@cocon/schemas';
import type { HomeHero, StoredEvent } from '@cocon/data';
import { ToastProvider } from '../../lib/toast';
import { strings } from '../../strings';
import { fakeTracker, gabriel, groceryItem, james, mia, storedEvent } from '../../test/fakes';
import { HomeScreen, type HomeCook, type HomeScreenProps } from './HomeScreen';
import { expectAccessible } from '../../test/axe';

const dims = vi.hoisted(() => ({ width: 390, height: 844 }));
vi.mock('react-native', async (actual) => ({ ...(await actual<typeof import('react-native')>()), useWindowDimensions: () => ({ ...dims, scale: 2, fontScale: 1 }) }));

afterEach(() => {
  cleanup();
  dims.width = 390;
  dims.height = 844;
});

const eva = { ...mia, id: 'm-eva', display_name: 'Eva', color: 'rose' as const };
const TODAY = '2026-10-25';
const NOW = new Date('2026-10-25T12:30:00Z');
const ev = (fields: Partial<StoredEvent>) => storedEvent({ starts_on: TODAY, ends_on: TODAY, ...fields });
/** A plan with a set time, one hour long. */
const at = (title: string, start: string, more: Partial<StoredEvent> = {}) =>
  ev({ title, time_type: 'custom', slots: [], start_time: start, end_time: `${String(Number(start.slice(0, 2)) + 1).padStart(2, '0')}${start.slice(2)}`, ...more });
const quiche: HomeHero = { id: 'r-quiche', name: 'Leek & bacon quiche', photo_path: null, created_by: eva.user_id, created_at: '2026-10-24T12:00:00Z' };
const todosCard = <View role="region" aria-label="My to-dos" />;

function setup(over: Partial<HomeScreenProps> = {}) {
  const navigate = { recipe: vi.fn(), newRecipe: vi.fn(), groceries: vi.fn(), family: vi.fn(), activity: vi.fn(), event: vi.fn(), agenda: vi.fn(), todos: vi.fn() };
  const props: HomeScreenProps = {
    me: gabriel,
    members: [gabriel, eva, james],
    today: TODAY,
    now: '12:30',
    nowDate: NOW,
    events: [],
    todos: todosCard,
    todoCount: 0,
    hero: quiche,
    groceries: [groceryItem({ name: 'Leek', catalog_key: 'leek' })],
    activity: [],
    onUndo: vi.fn(),
    tracker: fakeTracker(),
    navigate,
    ...over,
  };
  render(<HomeScreen {...props} />, { wrapper: ToastProvider });
  return { ...props, navigate };
}
const after = (a: HTMLElement, b: HTMLElement) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
const plansCard = (name: string | RegExp = 'Today’s plans') => within(screen.getByRole('region', { name }));

const cook = (id: string, step: number): HomeCook['cook'] => ({
  id,
  recipe_id: `r-${id}`,
  started_by: gabriel.user_id,
  started_at: '2026-10-25T12:25:00Z',
  last_active_at: '2026-10-25T12:28:00Z',
  current_step: step,
  variant_id: null,
  servings: 6,
  status: 'in_progress',
});
const quicheCook: HomeCook = { cook: cook('quiche', 2), name: 'Leek & bacon quiche', timer: '12:40' };
const soupCook: HomeCook = { cook: cook('soup', 0), name: 'Pumpkin soup', timer: null };

const entry = (n: number, source = 'app'): ActivityEntry => ({
  key: `${n}1111111-1111-4111-8111-111111111111`,
  actor_id: eva.user_id,
  source,
  kind: 'recipe_created',
  created_at: `2026-10-25T1${n}:00:00Z`,
  count: 1,
  names: [],
  recipe_id: null,
  recipe_name: `Soup ${n}`,
  from_recipe_name: null,
  event_id: null,
  event_name: null,
  event_when: null,
  event_secret: false,
  reminder_id: null,
  reminder_name: null,
  list_id: null,
  list_name: null,
  undone_by: null,
  undone_at: null,
  undo_action: null,
  can_undo: source !== 'app',
  can_restore: false,
});

describe('Home v2', () => {
  it('FR-001: header, date, greeting, day sentence, quick buttons, Today’s plans, My to-dos, the recipe card, Latest activity', () => {
    const { navigate } = setup({ events: [at('Surf lesson', '16:00')], todoCount: 1, activity: [entry(1)] });
    expect(screen.getByText('Our Cocon')).toBeTruthy();
    expect(screen.getByText('Sunday, Oct 25')).toBeTruthy();
    const hi = screen.getByRole('heading', { name: 'Hi Gabriel' });
    const sentence = screen.getByText('A calm day. First up: Surf lesson at 16:00.');
    const glance = screen.getByRole('navigation', { name: 'Today at a glance' });
    const plans = screen.getByRole('region', { name: 'Today’s plans' });
    const todos = screen.getByRole('region', { name: 'My to-dos' });
    const recipe = screen.getByText('Latest recipe');
    const activity = screen.getByRole('region', { name: 'Latest activity' });
    expect([after(hi, sentence), after(sentence, glance), after(glance, plans), after(plans, todos), after(todos, recipe), after(recipe, activity)]).toEqual([true, true, true, true, true, true]);
    fireEvent.click(screen.getByRole('link', { name: 'Family: Gabriel, Eva, James' }));
    expect(navigate.family).toHaveBeenCalled();
  });

  it('FR-002: none of the old Home is left: no toggles, no "+", no count tiles', () => {
    setup({ events: [at('Surf lesson', '16:00')], activity: [entry(1)] });
    expect(screen.queryByRole('button', { name: 'Add plan' })).toBeNull();
    expect(screen.queryByText('This week')).toBeNull();
    expect(screen.queryByText('AI only')).toBeNull();
    expect(screen.queryByText(/family recipes/)).toBeNull();
  });

  it('FR-003: a quiet day', () => {
    setup();
    expect(screen.getByText('Nothing planned today. Enjoy the quiet.')).toBeTruthy();
  });

  it('FR-004: the quick buttons count plans today (not multi-day ones), my to-dos and what’s left to buy, and open their screens', () => {
    const { navigate, tracker } = setup({
      events: [at('Surf lesson', '16:00'), at('Spa', '17:00'), ev({ title: 'School holidays', starts_on: '2026-10-20', ends_on: '2026-11-03', time_type: 'all_day', slots: [] })],
      todoCount: 4,
      groceries: [groceryItem({ id: 'a', name: 'Leek', catalog_key: 'leek' }), groceryItem({ id: 'c', name: 'Milk', catalog_key: 'milk' }), groceryItem({ id: 'd', name: 'Eggs', catalog_key: 'egg', checked: true })],
    });
    fireEvent.click(screen.getByRole('link', { name: '2 plans' }));
    expect(navigate.agenda).toHaveBeenCalled();
    expect(tracker.track).toHaveBeenCalledWith('home_quick_button_tapped', { target: 'plans', count: 2 });
    fireEvent.click(screen.getByRole('link', { name: '4 to-dos' }));
    expect(navigate.todos).toHaveBeenCalled();
    expect(tracker.track).toHaveBeenCalledWith('home_quick_button_tapped', { target: 'todos', count: 4 });
    fireEvent.click(screen.getByRole('link', { name: '2 to buy' }));
    expect(navigate.groceries).toHaveBeenCalled();
    expect(tracker.track).toHaveBeenCalledWith('home_quick_button_tapped', { target: 'groceries', count: 2 });
  });

  it('FR-004: zero shows "0", and one reads "1 plan"', () => {
    setup({ events: [at('Surf lesson', '16:00')], groceries: [] });
    expect(screen.getByRole('link', { name: '1 plan' })).toBeTruthy();
    expect(screen.getByRole('link', { name: '0 to-dos' })).toBeTruthy();
    expect(screen.getByRole('link', { name: '0 to buy' })).toBeTruthy();
  });
});

describe('Home v2 › Today’s plans (FR-005–FR-007)', () => {
  it('top 3 by start, then "See all 4 plans today" to the agenda; a row opens its plan', () => {
    const surf = at('Surf lesson', '16:00');
    const { navigate, tracker } = setup({ events: [at('Dinner', '20:00'), surf, at('Swim', '10:00', { members: [james.id], responsible_member_id: gabriel.id }), at('Spa', '17:00')] });
    const card = plansCard();
    expect(card.getAllByRole('link').map((l) => l.getAttribute('aria-label'))).toEqual([
      'Swim, 10:00 · Gabriel takes James',
      'Surf lesson, 16:00 · Gabriel',
      'Spa, 17:00 · Gabriel',
      'See all 4 plans today',
    ]);
    fireEvent.click(card.getByRole('link', { name: 'Surf lesson, 16:00 · Gabriel' }));
    expect(navigate.event).toHaveBeenCalledWith(surf.id, TODAY);
    expect(tracker.track).toHaveBeenCalledWith('homepage_calendar_event_tapped', { section: 'today' });
    fireEvent.click(card.getByRole('link', { name: 'See all 4 plans today' }));
    expect(navigate.agenda).toHaveBeenCalled();
    expect(tracker.track).toHaveBeenCalledWith('home_see_all_tapped', { card: 'plans', count: 4 });
  });

  it('the multi-day block: a trip line opens its plan; FR-007 empty with "Next up"', () => {
    const lyon = ev({ title: 'Eva in Lyon', category: 'travel', starts_on: TODAY, ends_on: '2026-10-26', time_type: 'all_day', slots: [], members: [eva.id], location: 'Lyon' });
    // FR-003: with nothing planned and nothing to do it would be a quiet day, so one to-do.
    const { navigate } = setup({ events: [lyon, ev({ title: 'Yoga', starts_on: '2026-10-30', ends_on: '2026-10-30', slots: ['evening'] })], todoCount: 1 });
    expect(screen.getByText('Big day: Eva is in Lyon.')).toBeTruthy();
    const card = plansCard();
    expect(card.getByText('Nothing planned today.')).toBeTruthy();
    expect(card.getByText('Next up: Yoga, Friday evening.')).toBeTruthy();
    expect(card.getByRole('img', { name: 'Trips' })).toBeTruthy();
    fireEvent.click(card.getByRole('link', { name: 'Eva in Lyon · day 1 of 2 · Eva' }));
    expect(navigate.event).toHaveBeenCalledWith(lyon.id, TODAY);
    expect(card.getByRole('link', { name: 'See all plans' })).toBeTruthy();
  });

  it('SC-002: a surprise hidden from me shows only its cover; someone else’s private plan opens the Busy sheet', () => {
    const { navigate } = setup({
      events: [
        at('Gabriel’s surprise party', '19:00', { members: ['everyone'], visibility: 'surprise', creator_member_id: eva.id, surprise: { hidden_from: [gabriel.id], cover_title: 'Dinner out', cover_note: null } }),
        ev({ title: 'Therapist', slots: ['afternoon'], members: [eva.id], visibility: 'private', creator_member_id: eva.id }),
      ],
    });
    expect(screen.queryByText(/surprise party/)).toBeNull();
    expect(plansCard().getByText('Dinner out')).toBeTruthy();
    fireEvent.click(plansCard().getByText('Busy'));
    expect(navigate.event).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeTruthy();
  });
});

describe('Home v2 › the recipe card (FR-010–FR-013)', () => {
  it('FR-011: Latest recipe, "Added by Eva · 1 day ago", opens the recipe', () => {
    const { navigate, tracker } = setup();
    expect(screen.getByText('Latest recipe')).toBeTruthy();
    expect(screen.getByText('Added by Eva · 1 day ago')).toBeTruthy();
    fireEvent.click(screen.getByRole('link', { name: 'Open Leek & bacon quiche' }));
    expect(navigate.recipe).toHaveBeenCalledWith('r-quiche');
    expect(tracker.track).toHaveBeenCalledWith('home_recipe_card_tapped', { state: 'latest' });
  });

  it('no recipes yet: "What’s for dinner?" opens the form', () => {
    const { navigate, tracker } = setup({ hero: null });
    fireEvent.click(screen.getByRole('button', { name: 'Add your first recipe' }));
    expect(navigate.newRecipe).toHaveBeenCalled();
    expect(tracker.track).toHaveBeenCalledWith('first_recipe_cta_tapped', {});
  });

  it('FR-013: cooking sits under the quick buttons, hides Latest, shows the step and the timer; tap resumes', () => {
    const onCookResume = vi.fn();
    const { tracker } = setup({ cooking: [quicheCook], onCookResume });
    expect(screen.queryByText('Latest recipe')).toBeNull();
    expect(screen.getByText('Cooking · step 3')).toBeTruthy();
    expect(screen.getByText('Timer: 12:40 left')).toBeTruthy();
    expect(after(screen.getByRole('navigation', { name: 'Today at a glance' }), screen.getByText('Cooking · step 3'))).toBe(true);
    expect(after(screen.getByText('Cooking · step 3'), screen.getByRole('region', { name: 'Today’s plans' }))).toBe(true);
    fireEvent.click(screen.getByRole('link', { name: 'Resume Leek & bacon quiche' }));
    expect(onCookResume).toHaveBeenCalledWith(quicheCook.cook);
    expect(tracker.track).toHaveBeenCalledWith('home_recipe_card_tapped', { state: 'cooking' });
  });

  it('FR-013: ⋮ swaps in Resume · Done · Stop; Done ends it at once, Stop asks first; ✕ closes', () => {
    const onCookDone = vi.fn();
    const onCookStop = vi.fn();
    const { tracker } = setup({ cooking: [quicheCook], onCookDone, onCookStop });
    fireEvent.click(screen.getByRole('button', { name: 'More options for Leek & bacon quiche' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close options for Leek & bacon quiche' }));
    expect(screen.queryByRole('button', { name: 'Done cooking Leek & bacon quiche' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'More options for Leek & bacon quiche' }));
    fireEvent.click(screen.getByRole('button', { name: 'Done cooking Leek & bacon quiche' }));
    expect(onCookDone).toHaveBeenCalledWith(quicheCook.cook, 'Leek & bacon quiche');
    expect(tracker.track).toHaveBeenCalledWith('home_cooking_action', { action: 'done' });
    fireEvent.click(screen.getByRole('button', { name: 'More options for Leek & bacon quiche' }));
    fireEvent.click(screen.getByRole('button', { name: 'Stop cooking Leek & bacon quiche' }));
    expect(onCookStop).not.toHaveBeenCalled();
    expect(screen.getByText('Stop cooking Leek & bacon quiche?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
    expect(onCookStop).toHaveBeenCalledWith(quicheCook.cook);
    expect(tracker.track).toHaveBeenCalledWith('home_cooking_action', { action: 'stop' });
  });

  it('FR-013: on another phone, who started it and when; two or more swipe side by side', async () => {
    setup({ cooking: [quicheCook, soupCook] });
    const region = screen.getByRole('region', { name: '2 recipes cooking' });
    expect(within(region).getByText('Gabriel · started 5 min ago')).toBeTruthy();
    expect(within(region).getByText('Timer: 12:40 left')).toBeTruthy();
    await expectAccessible();
  });

  it('offline: the card still resumes, the menu’s buttons are off', () => {
    setup({ cooking: [quicheCook], readOnly: true });
    fireEvent.click(screen.getByRole('button', { name: 'More options for Leek & bacon quiche' }));
    expect(screen.getByRole('button', { name: 'Done cooking Leek & bacon quiche' }).getAttribute('aria-disabled')).toBe('true');
  });
});

describe('Home v2 › Latest activity (FR-014)', () => {
  it('the last 3, an assistant’s change with the same circle and "via ChatGPT", Undo kept; See all activity', () => {
    const { navigate, tracker } = setup({ activity: [entry(1, 'chatgpt'), entry(2), entry(3), entry(4)] });
    const card = within(screen.getByRole('region', { name: 'Latest activity' }));
    expect(card.getAllByText(/added Soup \d/)).toHaveLength(3);
    expect(card.queryByText('AI')).toBeNull();
    expect(card.getByText(/via ChatGPT/)).toBeTruthy();
    expect(card.getByRole('button', { name: /Undo/ })).toBeTruthy();
    fireEvent.click(card.getByRole('link', { name: 'See all activity' }));
    expect(navigate.activity).toHaveBeenCalled();
    expect(tracker.track).toHaveBeenCalledWith('home_see_all_tapped', { card: 'activity', count: 4 });
  });

  it('a new family: Invite your family, and no activity card', () => {
    const { navigate } = setup({ members: [gabriel], hero: null, groceries: [] });
    expect(screen.queryByRole('region', { name: 'Latest activity' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Invite' }));
    expect(navigate.family).toHaveBeenCalled();
  });
});

/** SC-004: every string of Home 40 % longer, as a long language would make them. */
function stretchHome(): () => void {
  const undo: (() => void)[] = [];
  const pad = (s: string) => `${s}${'~'.repeat(Math.ceil(s.length * 0.4))}`;
  const walk = (node: Record<string, unknown>) => {
    for (const [key, value] of Object.entries(node)) {
      if (typeof value === 'string') {
        node[key] = pad(value);
        undo.push(() => (node[key] = value));
      } else if (typeof value === 'function') {
        node[key] = (...args: unknown[]) => {
          const out = (value as (...a: unknown[]) => unknown)(...args);
          return typeof out === 'string' ? pad(out) : out;
        };
        undo.push(() => (node[key] = value));
      } else if (value && typeof value === 'object' && !Array.isArray(value)) walk(value as Record<string, unknown>);
    }
  };
  walk(strings.home as unknown as Record<string, unknown>);
  walk(strings.activity as unknown as Record<string, unknown>);
  return () => undo.reverse().forEach((f) => f());
}

describe('Home v2 › long text (FR-016, SC-004)', () => {
  it('40 % longer: titles, rows, "See all" and the recipe card end with "…" on one line; the sentence and greeting wrap; numbers, badges and Undo never shrink', () => {
    const restore = stretchHome();
    try {
      setup({
        events: [at('A very long plan title that keeps going and going', '13:00', { members: ['everyone'] }), at('Swim', '12:15'), at('Spa', '17:00'), at('Dinner', '20:00')],
        todoCount: 12,
        cooking: [quicheCook],
        activity: [entry(1, 'chatgpt')],
      });
      // React Native Web draws `numberOfLines={1}` as one line with an ellipsis (its nowrap class).
      const oneLine = (el: HTMLElement) => el.className.includes('r-whiteSpace') && el.className.includes('r-textOverflow');
      const fixed = (el: HTMLElement) => el.style.flexShrink === '0';
      const card = plansCard(/^Today’s plans~+$/);
      expect(oneLine(card.getByRole('heading', { name: /^Today’s plans~+$/ }))).toBe(true);
      expect(oneLine(card.getByText('A very long plan title that keeps going and going'))).toBe(true);
      expect(oneLine(card.getByText(/^See all 4 plans today~+$/))).toBe(true);
      expect(oneLine(screen.getByText(/^Cooking · step 3~+$/))).toBe(true);
      expect(oneLine(screen.getByText('Leek & bacon quiche'))).toBe(true);
      expect(oneLine(screen.getByText(/^Timer: 12:40 left~+$/))).toBe(true);
      expect(oneLine(screen.getByText(/^Busy day ahead/))).toBe(false);
      expect(oneLine(screen.getByRole('heading', { name: /^Hi Gabriel~+$/ }))).toBe(false);
      expect(fixed(screen.getByText('12'))).toBe(true);
      expect(fixed(card.getByText(/^Now/).parentElement as HTMLElement)).toBe(true);
      const undo = within(screen.getByRole('region', { name: /^Latest activity~+$/ })).getByRole('button', { name: /Undo/ });
      expect(fixed(undo.parentElement as HTMLElement)).toBe(true);
    } finally {
      restore();
    }
  });
});

describe('Home v2 on larger screens (spec 068, 096)', () => {
  const size = (width: number, height: number) => {
    dims.width = width;
    dims.height = height;
  };
  const items = (id: string) => Array.from(screen.getByTestId(id).children);
  const holds = (item: Element | undefined, node: HTMLElement) => item?.contains(node) ?? false;

  it('on the phone, one column', () => {
    setup();
    expect(screen.queryByTestId('home-left')).toBeNull();
  });

  it('at 820: the quick buttons across, then plans and to-dos on the left; the recipe card, activity and invite on the right', () => {
    size(820, 1180);
    setup({ activity: [entry(1)], members: [gabriel] });
    const glance = screen.getByRole('navigation', { name: 'Today at a glance' });
    expect(screen.getByTestId('home-left').contains(glance)).toBe(false);
    const left = items('home-left');
    expect(holds(left[0], screen.getByRole('region', { name: 'Today’s plans' }))).toBe(true);
    expect(holds(left[1], screen.getByRole('region', { name: 'My to-dos' }))).toBe(true);
    const right = items('home-right');
    expect(holds(right[0], screen.getByText('Latest recipe'))).toBe(true);
    expect(holds(right[1], screen.getByRole('region', { name: 'Latest activity' }))).toBe(true);
    expect(holds(right[2], screen.getByText('Invite your family'))).toBe(true);
  });

  it('at 1180: the date, greeting and sentence sit in the pinned row, once', async () => {
    size(1180, 820);
    setup();
    const pinned = within(screen.getByTestId('tab-pinned'));
    expect(pinned.getByRole('heading', { name: 'Hi Gabriel' })).toBeTruthy();
    expect(pinned.getByText('Nothing planned today. Enjoy the quiet.')).toBeTruthy();
    expect(screen.getAllByText('Nothing planned today. Enjoy the quiet.')).toHaveLength(1);
    await expectAccessible();
  });
});
