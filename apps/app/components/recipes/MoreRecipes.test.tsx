// Spec 116 in the app: More recipes, other families' recipes and recipe lists beside our own.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import type { FoundRecipe, SourceList } from '@cocon/schemas';
import type { RecipeListItem, StoredList } from '@cocon/data';
import { expectAccessible } from '../../test/axe';
import { family, gabriel, notFollowed } from '../../test/fakes';
import { strings } from '../../strings';
import { render } from '../../test/render';

const h = vi.hoisted(() => ({
  width: 390,
  params: {} as Record<string, string>,
  router: { push: vi.fn(), replace: vi.fn(), back: vi.fn(), canGoBack: () => true, setParams: vi.fn(), dismissTo: vi.fn(), navigate: vi.fn() },
  invoke: vi.fn(),
  tracker: { track: vi.fn() },
  online: true,
  data: {} as Record<string, ReturnType<typeof vi.fn>>,
}));
vi.mock('react-native', async (actual) => ({ ...(await actual<typeof import('react-native')>()), useWindowDimensions: () => ({ width: h.width, height: 844, scale: 2, fontScale: 1 }) }));
vi.mock('expo-router', () => ({ router: h.router, useLocalSearchParams: () => h.params, usePathname: () => '/recipes/more', Redirect: () => null }));
vi.mock('expo-linking', () => ({ createURL: (p: string) => `ourcocon://${p}` }));
vi.mock('expo-clipboard', () => ({ setStringAsync: vi.fn() }));
vi.mock('expo-crypto', () => ({ randomUUID: () => 'x' }));
vi.mock('expo-image-picker', () => ({}));
vi.mock('expo-image-manipulator', () => ({}));
vi.mock('../../lib/language', () => ({ useLanguage: () => ({ language: 'en' }) }));
vi.mock('../../lib/online', () => ({ useOnline: () => h.online }));
vi.mock('../RouteRail', () => ({ RouteRail: () => null }));
vi.mock('../../lib/app-details', () => ({ appDetails: () => ({}) }));
vi.mock('../../lib/session', () => ({
  useSession: () => ({
    state: { status: 'ready', family: { ...family, name: 'The Demanges' }, members: [gabriel], me: gabriel, userId: gabriel.user_id },
    client: { functions: { invoke: h.invoke }, auth: { getSession: async () => ({ data: { session: null } }) } },
    tracker: h.tracker,
  }),
}));
vi.mock('@cocon/data', async (actual) => {
  const real = await actual<typeof import('@cocon/data')>();
  const fakes = Object.fromEntries(
    ['loadLists', 'loadListPins', 'setListPin', 'loadGroceryList', 'loadGroceryShare', 'loadSharedListIds', 'loadList', 'loadTitles', 'loadTitle', 'loadTitleNames', 'loadTitleWatches', 'loadCalendarSettings', 'loadPublicFollowers', 'addTitle', 'removeTitle', 'deleteList', 'makeListOurs', 'setListPublic', 'takeFollowEnded', 'updateList', 'createList', 'loadHiddenMakers', 'hideMaker', 'showMakers', 'loadRecipeList', 'loadListRecipes', 'loadGiftNames', 'createGift', 'deleteGift'].map((k) => [k, vi.fn()]),
  );
  Object.assign(h.data, fakes);
  return { ...real, ...fakes };
});

vi.mock('../../lib/config', () => ({ loadConfig: () => ({ supabaseUrl: 'https://api.test' }) }));
vi.mock('../../lib/tracker', () => ({ config: { supabaseUrl: 'https://api.test' } }));
vi.mock('../../lib/recipe-settings', async () => {
  const { defaultCooking } = await import('../../lib/recipe-view');
  return { useCookingSettings: () => defaultCooking };
});

const { default: MoreRecipesRoute } = await import('../../app/recipes/more');
const { default: PublicRecipeRoute } = await import('../../app/recipes/more/[ref]');
const { useRecipeList } = await import('./use-recipe-list');
const { carrySearch, takeSearch } = await import('../../lib/list-sources');

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const REF = id(9);
const [HOUSE, SABLES, LEEK] = [id(11), id(12), id(13)];
const own: StoredList = {
  id: id(1), type: 'recipe', name: 'Our cookbook', visibility: 'family', body: '', settings: {}, edited_by: gabriel.user_id, edited_at: '2026-12-16T10:00:00Z',
  edited_via_link: false, ...notFollowed, created_by: gabriel.user_id, created_at: '2026-12-15T10:00:00Z', source: 'app',
};
const ours = (rid: string, over: Partial<RecipeListItem>): RecipeListItem => ({
  id: rid, name: 'Ours', description: null, serves: 4, total_minutes: 30, cuisine: null, best_months: [], photo_path: null, created_by: gabriel.user_id, source: 'app', source_text: null,
  followed_from: null, followed_maker: null, saved_from: null, stepCount: 1, created_at: '2026-12-01T10:00:00Z', ingredientNames: [], variantCount: 0, ...over,
});
const FLOUR = id(81);
const fullRecipe = {
  recipe: {
    name: 'Gingerbread house', description: 'Four walls.', serves: 8, total_minutes: 105, prep_minutes: null, cuisine: null, best_months: [], photo_path: null, shared_by: null,
    source_text: 'La Cuisine de Mamie', source: 'app', author_name: null, base_name: null, variants: [], facts: {},
    ingredients: [{ id: FLOUR, name: 'Flour', catalog_key: null, quantity: 500, unit: 'g', size_word: null, weight_per_piece_g: null, piece_noun_singular: null, piece_noun_plural: null, prep_note: null }],
    steps: [{ id: id(82), name: 'Rest', body: `Knead {ing:${FLOUR}} and rest.`, timer_seconds: 600, timer_label: null, temp_check_c: null, temp_check_text: null, tip: null, photo_path: null }],
  },
  signedPhotos: {}, list: { ref: REF, name: 'Our Christmas baking', maker: 'Les Martin' },
};

const found = (rid: string, name: string, maker = 'Les Martin'): FoundRecipe => ({ id: rid, name, total_minutes: 105, serves: 8, photo: null, maker });
const listOf = (over: Partial<SourceList> = {}): SourceList => ({
  type: 'recipe', source: 'cocon', ref: REF, name: 'One-pan dinners', maker: 'Les Martin', about: null, count: 17, likes: null, follows: 29, updated_at: '2026-12-18T10:00:00Z', posters: [], photos: [], ...over,
});
const popular = { recipes: [found(HOUSE, 'Gingerbread house'), found(SABLES, 'Sablés de Noël')], total: 2, lists: [listOf(), listOf({ ref: id(99), name: 'Our Christmas baking' })] };

let more: (body: { query?: string; offset: number }) => unknown;
beforeEach(() => {
  h.width = 390;
  h.online = true;
  h.params = {};
  vi.clearAllMocks();
  more = (b) => (b.query ? { recipes: [found(LEEK, 'Leek gratin', 'The Nguyen cocon')], total: 1, lists: [] } : popular);
  h.invoke.mockImplementation(async (_name: string, { body }: { body: { op: string; query?: string; offset: number } }) => {
    const a = body.op === 'recipes' ? more(body) : body.op === 'recipe' ? fullRecipe : body.op === 'save_recipe' ? { recipe_id: id(50) } : {};
    if (typeof a !== 'number') return { data: a, error: null };
    return { data: null, error: { context: new Response(JSON.stringify({ status: a === 429 ? 'too_many' : 'unavailable' }), { status: a }) } };
  });
  h.data.loadLists?.mockResolvedValue([own, { ...own, id: id(2), name: 'Our Christmas baking', follows_source: 'cocon', follows_ref: id(99), follows_maker: 'Les Martin', synced_at: new Date().toISOString() }, { ...own, id: id(3), type: 'classic', name: 'Holidays' }]);
  for (const k of ['loadListPins', 'loadGroceryList', 'loadSharedListIds', 'loadTitles', 'loadTitleNames', 'loadTitleWatches', 'loadGiftNames']) h.data[k]?.mockResolvedValue([]);
  h.data.loadGroceryShare?.mockResolvedValue(null);
  h.data.loadRecipeList?.mockResolvedValue([ours(id(31), { name: 'Tarte aux poireaux', saved_from: SABLES })]);
  h.data.loadListRecipes?.mockResolvedValue([{ list_id: own.id, recipe_id: id(31) }]);
});
afterEach(cleanup);

const page = (node: ReactNode) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
};
const show = () => page(<MoreRecipesRoute />);
const asked = () => h.invoke.mock.calls.map((c) => (c[1] as { body: { op: string } }).body).filter((b) => b.op === 'recipes');
const type = (text: string) => fireEvent.change(screen.getByRole('searchbox', { name: 'Search recipes from other families' }), { target: { value: text } });
const slow = { timeout: 3000 };

describe('More recipes (spec 116)', () => {
  it('the popular ones with who made them; + saves, a tick only on a saved one; a row opens it before saving', async () => {
    show();
    expect(await screen.findByRole('heading', { name: 'Popular this week' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Gingerbread house, 1 h 45 · Serves 8, Les Martin' })).toBeTruthy();
    expect(await screen.findByRole('img', { name: 'Sablés de Noël saved' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save Sablés de Noël to our recipes' })).toBeNull();
    expect(h.tracker.track.mock.calls).toEqual([['more_recipes_opened', { from: 'button' }]]);
    await expectAccessible();
    fireEvent.click(screen.getByRole('button', { name: 'Save Gingerbread house to our recipes' }));
    expect(await screen.findByText('Saved. It’s yours to change.')).toBeTruthy();
    expect(h.tracker.track).toHaveBeenCalledWith('public_recipe_saved', { from: 'more' });
    fireEvent.click(screen.getByRole('link', { name: /^Gingerbread house/ }));
    expect(h.router.push).toHaveBeenLastCalledWith(`/recipes/more/${HOUSE}?from=popular`);
    fireEvent.click(screen.getByRole('link', { name: /^Sablés/ }));
    expect(h.router.push).toHaveBeenLastCalledWith(`/recipes/${id(31)}`);
  });

  it('opens with the search that found nothing at home; both counts, and the search stays on Lists', async () => {
    h.params = { from: 'no_match' };
    carrySearch('poireau');
    show();
    expect(await screen.findByRole('link', { name: /^Leek gratin/ })).toBeTruthy();
    expect(asked()).toEqual([{ op: 'recipes', query: 'poireau', offset: 0 }]);
    // Our own list has a leek tart in it.
    fireEvent.click(await screen.findByRole('button', { name: 'Lists · 1' }));
    expect(await screen.findByText('Our cookbook')).toBeTruthy();
    expect(screen.queryByText('From other families')).toBeNull();
    expect(screen.getByRole<HTMLInputElement>('searchbox').value).toBe('poireau');
    expect(screen.getByRole('button', { name: 'Recipes · 1' })).toBeTruthy();
    // Counted, never its words.
    expect(h.tracker.track.mock.calls).toEqual([['more_recipes_opened', { from: 'no_match' }], ['more_recipes_searched', { query_length: 7, recipes: 1, lists: 1 }]]);
    type('');
    expect(await screen.findByText('From other families')).toBeTruthy();
  });

  it('Lists: ours, followed ones included, with their menu; one we follow is not repeated below', async () => {
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Lists' }));
    expect(await screen.findByText('Your lists')).toBeTruthy();
    expect(await screen.findByText('1 recipe')).toBeTruthy();
    expect(screen.getByText(/^Following/)).toBeTruthy();
    expect(screen.queryByText('Holidays')).toBeNull();
    expect(screen.getAllByText('Our Christmas baking')).toHaveLength(1);
    await expectAccessible();
    fireEvent.click(screen.getByRole('link', { name: /^One-pan dinners/ }));
    expect(h.router.push).toHaveBeenLastCalledWith(`/lists/follow/cocon/${REF}?kind=recipe`);
    fireEvent.click(screen.getByText('Our cookbook'));
    expect(h.router.push).toHaveBeenLastCalledWith(`/lists/${own.id}`);
    expect(h.tracker.track).toHaveBeenCalledWith('list_opened', { type: 'recipe', from: 'recipes' });
    fireEvent.click(screen.getByRole('button', { name: 'More for Our cookbook' }));
    expect(await screen.findByText('List settings')).toBeTruthy();
  });

  it('20 at a time; nothing found, nothing public, failed and too many each say so', async () => {
    const names = (from: number, n: number) => Array.from({ length: n }, (_, i) => found(id(100 + from + i), `Soup ${from + i}`));
    more = (b) => (!b.query ? { recipes: [], total: 0, lists: [] } : b.query === 'zzz' ? { recipes: [], total: 0, lists: [] } : b.offset === 0 ? { recipes: names(0, 20), total: 25, lists: [] } : { recipes: names(20, 5), total: 25, lists: [] });
    show();
    expect(await screen.findByText('No recipes from other families yet. Make one of your lists public to be the first.')).toBeTruthy();
    type('soup');
    const button = await screen.findByRole('button', { name: '+ 5 more' }, slow);
    const answer = more;
    more = () => 429;
    fireEvent.click(button);
    expect(await screen.findByText('Too many searches for now. Try again later.')).toBeTruthy();
    expect(screen.getByText('Soup 0')).toBeTruthy();
    more = answer;
    fireEvent.click(screen.getByRole('button', { name: '+ 5 more' }));
    expect(await screen.findByText('Soup 24')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /more$/ })).toBeNull();
    type('zzz');
    expect(await screen.findByText('No recipes match “zzz”.', {}, slow)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Lists · 0' }));
    expect(await screen.findByText('No lists match “zzz”.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Recipes · 0' }));
    more = () => 503;
    type('leek');
    expect(await screen.findByText("Couldn't load recipes. Check your connection and try again.", {}, slow)).toBeTruthy();
    more = () => 429;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Too many searches for now. Try again later.')).toBeTruthy();
  });

  it('our lists that cannot load say so, with Try again, and the search still counts', async () => {
    h.data.loadLists?.mockRejectedValue(new Error('down'));
    carrySearch('poireau');
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Lists' }));
    expect(await screen.findByText(strings.lists.loadFailed)).toBeTruthy();
    expect(h.tracker.track).toHaveBeenCalledWith('more_recipes_searched', { query_length: 7, recipes: 1, lists: 0 });
    h.data.loadLists?.mockResolvedValue([own]);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Our cookbook')).toBeTruthy();
  });

  it('a recipe on its own page says where it was opened from; a list when nothing says', async () => {
    for (const [from, sent] of [['search', 'search'], ['popular', 'popular'], [undefined, 'list']] as const) {
      h.params = { ref: HOUSE, ...(from ? { from } : {}) };
      page(<PublicRecipeRoute />);
      await waitFor(() => expect(h.tracker.track).toHaveBeenLastCalledWith('public_recipe_viewed', { from: sent }));
      cleanup();
    }
  });

  it('from Recipes: the button, or the search that found nothing, its words never in the address', () => {
    let list: ReturnType<typeof useRecipeList> | undefined;
    const Probe = () => {
      list = useRecipeList(false);
      return null;
    };
    page(<Probe />);
    list?.onMoreRecipes();
    expect(h.router.push).toHaveBeenLastCalledWith('/recipes/more?from=button');
    expect(takeSearch()).toBeNull();
    list?.onMoreRecipes('ramen');
    expect(h.router.push).toHaveBeenLastCalledWith('/recipes/more?from=no_match');
    expect(takeSearch()).toBe('ramen');
    expect(takeSearch()).toBeNull();
  });

  it('two columns from 600, one below', async () => {
    const perLine = () => (screen.getByRole('link', { name: /^Gingerbread/ }).closest('[role=listitem]')?.parentElement?.querySelectorAll('[role=listitem]').length);
    show();
    await screen.findByText('Gingerbread house');
    expect(perLine()).toBe(1);
    cleanup();
    h.width = 768;
    show();
    await screen.findByText('Gingerbread house');
    expect(perLine()).toBe(2);
    await expectAccessible();
  });

  it('from 960: the first one open beside the column, counted only once picked; saving keeps it open', async () => {
    h.width = 1280;
    const { rerender } = show();
    expect(await screen.findByRole('heading', { name: 'Gingerbread house', level: 1 })).toBeTruthy();
    expect(screen.getByRole('link', { name: /^Gingerbread house/ }).getAttribute('aria-current')).toBe('page');
    expect(h.tracker.track).not.toHaveBeenCalledWith('public_recipe_viewed', expect.anything());
    await expectAccessible();
    fireEvent.click(screen.getByRole('link', { name: /^Sablés/ }));
    expect(h.router.setParams).toHaveBeenCalledWith({ ref: SABLES });
    h.params = { ref: SABLES };
    rerender(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MoreRecipesRoute /></QueryClientProvider>);
    await waitFor(() => expect(h.tracker.track).toHaveBeenCalledWith('public_recipe_viewed', { from: 'popular' }));
    // Saved already: it opens ours (the fake answers the same page for every recipe).
    fireEvent.click(await screen.findByRole('button', { name: 'Open Gingerbread house in our recipes' }));
    expect(h.router.push).toHaveBeenLastCalledWith(`/recipes/${id(31)}`);
  });
});
