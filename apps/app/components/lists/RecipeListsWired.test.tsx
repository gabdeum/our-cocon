// Spec 114, wired to the data and the events: Choose recipes from a list (FR-007), New list
// (FR-005), List settings (FR-008), a recipe's chip (FR-009) and the Lists pill (FR-010, SC-005).
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import type { RecipeListItem, StoredList } from '@cocon/data';
import { family, gabriel, notFollowed } from '../../test/fakes';
import { render } from '../../test/render';
import { ToastProvider } from '../../lib/toast';
import { strings } from '../../strings';

const h = vi.hoisted(() => ({
  params: {} as Record<string, string>,
  router: { push: vi.fn(), replace: vi.fn(), back: vi.fn(), canGoBack: () => true, dismissTo: vi.fn() },
  tracker: { track: vi.fn() },
  data: {} as Record<string, ReturnType<typeof vi.fn>>,
}));
vi.mock('react-native', async (actual) => ({ ...(await actual<typeof import('react-native')>()), useWindowDimensions: () => ({ width: 390, height: 844, scale: 2, fontScale: 1 }) }));
vi.mock('expo-router', () => ({ router: h.router, useLocalSearchParams: () => h.params, usePathname: () => '/recipes', Redirect: () => null }));
vi.mock('expo-linking', () => ({ createURL: (p: string) => `ourcocon://${p}` }));
vi.mock('expo-clipboard', () => ({ setStringAsync: vi.fn() }));
vi.mock('expo-crypto', () => ({ randomUUID: () => 'x' }));
vi.mock('expo-image-picker', () => ({}));
vi.mock('expo-image-manipulator', () => ({}));
vi.mock('../../lib/language', () => ({ useLanguage: () => ({ language: 'en' }) }));
vi.mock('../../lib/online', () => ({ useOnline: () => true }));
vi.mock('../../lib/session', () => {
  const client = {};
  return { useSession: () => ({ state: { status: 'ready', family, members: [gabriel], me: gabriel, userId: gabriel.user_id }, client, tracker: h.tracker }) };
});
vi.mock('@cocon/data', async (actual) => {
  const real = await actual<typeof import('@cocon/data')>();
  const fakes = Object.fromEntries(['loadLists', 'loadList', 'loadRecipeList', 'loadListRecipes', 'changeListRecipes', 'createRecipeList', 'updateList', 'loadCalendarSettings', 'loadPublicFollowers', 'loadJoinedLists', 'lendRecipes', 'takeBackRecipe'].map((k) => [k, vi.fn()]));
  Object.assign(h.data, fakes);
  return { ...real, ...fakes };
});

const { RecipeListScreen } = await import('./RecipeListScreen');
const { ListSettingsPanel } = await import('./ListSettingsPanel');
const { useRecipeListChoices } = await import('./use-recipe-lists');
const { useRecipeInLists } = await import('../recipes/use-recipe-in-lists');
const { default: NewListRoute } = await import('../../app/lists/new');

const LIST = '00000000-0000-4000-8000-000000000001';
const id = (n: number) => `00000000-0000-4000-8000-0000000000a${n}`;
const recipe = (n: number, name: string): RecipeListItem => ({
  id: id(n), name, description: null, serves: 4, total_minutes: 30, cuisine: null, best_months: [], photo_path: null, created_by: gabriel.user_id, source: 'app', source_text: null, followed_from: null, followed_maker: null, saved_from: null,
  stepCount: 1, created_at: `2026-12-2${n}T10:00:00Z`, ingredientNames: [], variantCount: 0,
});
const quiche = recipe(1, 'Quiche');
const soup = recipe(2, 'Soup');
const dinners: StoredList = {
  id: LIST, type: 'recipe', name: 'Dinners', visibility: 'family', body: '', settings: {}, edited_by: gabriel.user_id, edited_at: '2026-12-30T10:00:00Z', edited_via_link: false,
  ...notFollowed, created_by: gabriel.user_id, created_at: '2026-12-30T10:00:00Z', source: 'app',
};

beforeEach(() => {
  vi.clearAllMocks();
  h.params = {};
  h.data.loadLists?.mockResolvedValue([dinners]);
  h.data.loadList?.mockResolvedValue(dinners);
  h.data.loadRecipeList?.mockResolvedValue([quiche, soup]);
  h.data.loadListRecipes?.mockResolvedValue([{ list_id: LIST, recipe_id: id(1), created_at: '2026-12-30T10:00:00Z' }]);
  h.data.changeListRecipes?.mockResolvedValue(undefined);
  h.data.createRecipeList?.mockResolvedValue(LIST);
  h.data.updateList?.mockResolvedValue(undefined);
  h.data.loadCalendarSettings?.mockResolvedValue({ homeTimeZone: 'Europe/Paris' });
  h.data.loadPublicFollowers?.mockResolvedValue({});
  h.data.loadJoinedLists?.mockResolvedValue([]);
});
afterEach(cleanup);

const show = (node: ReactNode) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ToastProvider>{node}</ToastProvider>
    </QueryClientProvider>,
  );
const ticked = (name: RegExp) => screen.getByRole('checkbox', { name }).getAttribute('aria-checked');

it('FR-007: opens with the current recipes ticked and saves only what changed; a failure keeps the ticks', async () => {
  show(<RecipeListScreen list={dinners} onSettings={vi.fn()} />);
  await screen.findByText('1 recipe');
  fireEvent.click(screen.getByRole('button', { name: 'Choose recipes' }));
  expect([ticked(/Quiche/), ticked(/Soup/)]).toEqual(['true', 'false']);
  fireEvent.click(screen.getByRole('checkbox', { name: /Soup/ }));

  h.data.changeListRecipes?.mockRejectedValueOnce(new Error('offline'));
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await screen.findByText(strings.lists.recipes.saveFailed);
  expect(ticked(/Soup/)).toBe('true');
  expect(h.tracker.track).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(screen.queryByRole('checkbox')).toBeNull());
  expect(h.data.changeListRecipes).toHaveBeenLastCalledWith(expect.anything(), LIST, { add: [id(2)], remove: [] });
  expect(h.tracker.track).toHaveBeenCalledWith('recipe_list_filled', { count: 2, all: true, auto_add: false, from: 'list' });
});

it('FR-005, FR-009: New list from a recipe has it ticked, and opens the list it makes', async () => {
  h.params = { type: 'recipe', recipe: id(2) };
  show(<NewListRoute />);
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Soups' } });
  fireEvent.click(screen.getByRole('button', { name: 'Choose recipes' }));
  await screen.findByText('1 of 2 selected');
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Create list' }));
  await waitFor(() => expect(h.router.replace).toHaveBeenCalledWith(`/lists/${LIST}`));
  expect(h.data.createRecipeList).toHaveBeenCalledWith(expect.anything(), 'Soups', [id(2)], false);
  expect(h.tracker.track).toHaveBeenCalledWith('list_created', { type: 'recipe', visibility: 'family' });
  expect(h.tracker.track).toHaveBeenCalledWith('recipe_list_filled', { count: 1, all: false, auto_add: false, from: 'new_list' });
});

it('FR-008: the switch in List settings saves and is counted', async () => {
  show(<ListSettingsPanel id={LIST} onClose={vi.fn()} leave={(go) => go()} />);
  fireEvent.click(await screen.findByRole('switch', { name: 'Add new recipes automatically' }));
  await waitFor(() => expect(h.tracker.track).toHaveBeenCalledWith('recipe_list_auto_changed', { on: true }));
  expect(h.data.updateList).toHaveBeenCalledWith(expect.anything(), LIST, { auto_add: true });
});

function Chip({ of }: { of: RecipeListItem }) {
  const { chip, sheet } = useRecipeInLists({ ...of, deleted_at: null }, undefined);
  return (
    <>
      {chip ? <button onClick={chip.onPress}>{chip.label}</button> : null}
      {sheet}
    </>
  );
}

it('FR-009: a recipe’s chip, Add to a list, and New list with this recipe', async () => {
  show(<Chip of={soup} />);
  fireEvent.click(await screen.findByText('Add to a list'));
  fireEvent.click(await screen.findByRole('button', { name: 'Add to Dinners' }));
  await waitFor(() => expect(h.tracker.track).toHaveBeenCalledWith('recipe_added_to_list', { lists: 1 }));
  expect(h.data.changeListRecipes).toHaveBeenCalledWith(expect.anything(), LIST, { add: [id(2)] });
  fireEvent.click(screen.getByText('New list'));
  expect(h.router.push).toHaveBeenCalledWith(`/lists/new?type=recipe&recipe=${id(2)}`);
});

it('spec 120: a recipe goes on a list another cocon shares to edit, and off it again', async () => {
  const theirs = { id: id(8), token: 't', guest: id(9), type: 'recipe', name: 'Sunday recipes', shared_by: ['Nina'], access: 'edit', items: 3, ours: [], created_at: '' };
  h.data.loadJoinedLists?.mockResolvedValue([theirs, { ...theirs, id: id(7), name: 'Only looking', access: 'look' }]);
  h.data.lendRecipes?.mockResolvedValue(1);
  show(<Chip of={soup} />);
  fireEvent.click(await screen.findByText('Add to a list'));
  await screen.findByText('Shared by Nina · 3 recipes');
  expect(screen.queryByText('Only looking')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Add to Sunday recipes' }));
  await screen.findByText('Shared by Nina · 4 recipes');
  expect(h.data.lendRecipes).toHaveBeenCalledWith(expect.anything(), id(8), [id(2)]);
  expect(h.data.changeListRecipes).not.toHaveBeenCalled();
  expect(h.tracker.track).toHaveBeenCalledWith('shared_list_recipes_added', { count: 1, from: 'recipe' });
  cleanup();

  h.data.loadJoinedLists?.mockResolvedValue([{ ...theirs, ours: [id(2)] }]);
  show(<Chip of={soup} />);
  fireEvent.click(await screen.findByText('Sunday recipes'));
  fireEvent.click(await screen.findByRole('button', { name: /Sunday recipes/, pressed: true }));
  await waitFor(() => expect(h.data.takeBackRecipe).toHaveBeenCalledWith(expect.anything(), id(8), id(2)));
});

it('spec 120: a recipe another cocon put on a list of ours is there to untick', async () => {
  h.data.loadRecipeList?.mockResolvedValue([quiche, { ...soup, followed_from: id(5), followed_maker: 'The Martins' }]);
  h.data.loadListRecipes?.mockResolvedValue([{ list_id: LIST, recipe_id: id(2), created_at: '2026-12-30T10:00:00Z' }]);
  show(<RecipeListScreen list={dinners} onSettings={vi.fn()} />);
  await screen.findByText('From The Martins');
  fireEvent.click(screen.getByRole('button', { name: 'Choose recipes' }));
  expect([ticked(/Quiche/), ticked(/Soup/)]).toEqual(['false', 'true']);
  fireEvent.click(screen.getByRole('checkbox', { name: /Soup/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(h.data.changeListRecipes).toHaveBeenCalledWith(expect.anything(), LIST, { add: [], remove: [id(2)] }));
});

it('SC-005: without a recipe list, nothing more is read', async () => {
  h.data.loadLists?.mockResolvedValue([{ ...dinners, type: 'classic' }]);
  const Count = () => <p>{useRecipeListChoices()?.length ?? 'waiting'}</p>;
  show(<Count />);
  await screen.findByText('0');
  expect(h.data.loadListRecipes).not.toHaveBeenCalled();
});
