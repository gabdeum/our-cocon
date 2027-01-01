// Spec 115 part A in the app: other families' recipe lists and wish lists before following them
// (FR-009), a recipe before saving it (FR-011), hiding a maker (FR-015), reporting a recipe (FR-016),
// and followed recipes and lists, which stay read only (FR-012, FR-013).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import type { PublicGiftRow, PublicListType, SourceList } from '@cocon/schemas';
import type { RecipeListItem, StoredGift, StoredList } from '@cocon/data';
import { expectAccessible } from '../../test/axe';
import { fakeTracker, family, gabriel, notFollowed } from '../../test/fakes';
import { render } from '../../test/render';

const h = vi.hoisted(() => ({
  width: 390,
  params: {} as Record<string, string>,
  router: { push: vi.fn(), replace: vi.fn(), back: vi.fn(), canGoBack: () => true, setParams: vi.fn(), dismissTo: vi.fn(), navigate: vi.fn() },
  invoke: vi.fn(),
  tracker: { track: vi.fn() },
  online: true,
  notifications: { supported: true, status: 'granted', prefs: { lists_on: true }, maybeAsk: vi.fn() },
  data: {} as Record<string, ReturnType<typeof vi.fn>>,
}));
vi.mock('react-native', async (actual) => ({ ...(await actual<typeof import('react-native')>()), useWindowDimensions: () => ({ width: h.width, height: 844, scale: 2, fontScale: 1 }) }));
vi.mock('expo-router', () => ({ router: h.router, useLocalSearchParams: () => h.params, usePathname: () => '/lists/follow', Redirect: () => null }));
vi.mock('expo-linking', () => ({ createURL: (p: string) => `ourcocon://${p}` }));
vi.mock('expo-clipboard', () => ({ setStringAsync: vi.fn() }));
vi.mock('expo-crypto', () => ({ randomUUID: () => 'x' }));
vi.mock('expo-image-picker', () => ({}));
vi.mock('expo-image-manipulator', () => ({}));
vi.mock('../../lib/language', () => ({ useLanguage: () => ({ language: 'en' }) }));
vi.mock('../../lib/online', () => ({ useOnline: () => h.online }));
vi.mock('../../lib/notifications-context', () => ({ useNotifications: () => h.notifications }));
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
    ['loadLists', 'loadList', 'loadTitles', 'loadTitle', 'loadTitleNames', 'loadTitleWatches', 'loadCalendarSettings', 'loadPublicFollowers', 'addTitle', 'removeTitle', 'deleteList', 'makeListOurs', 'setListPublic', 'takeFollowEnded', 'updateList', 'createList', 'loadHiddenMakers', 'hideMaker', 'showMakers', 'loadRecipeList', 'loadListRecipes', 'loadGiftNames', 'createGift', 'deleteGift', 'loadListNews', 'setListNews'].map((k) => [k, vi.fn()]),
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

const { FollowScreen } = await import('./FollowScreen');
const { GiftList } = await import('./GiftList');
const { ListSettingsPanel } = await import('./ListSettingsPanel');
const { RecipeListPage } = await import('./RecipeListPage');
const { default: NewListRoute } = await import('../../app/lists/new');
const { default: PublicRecipeRoute } = await import('../../app/recipes/more/[ref]');
const { HelpWriteRoute } = await import('../help/HelpWriteRoute');

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const REF = id(9);
const FOLLOWED = id(2);
const [HOUSE, SABLES, BUCHE] = [id(11), id(12), id(13)];
const own: StoredList = {
  id: id(1), type: 'gift', name: 'For the flat', visibility: 'family', body: '', settings: {}, edited_by: gabriel.user_id, edited_at: '2026-12-16T10:00:00Z',
  edited_via_link: false, ...notFollowed, created_by: gabriel.user_id, created_at: '2026-12-15T10:00:00Z', source: 'app',
};
const followed = (type: 'recipe' | 'gift'): StoredList => ({ ...own, id: FOLLOWED, type, name: 'Our Christmas baking', follows_source: 'cocon', follows_ref: REF, follows_maker: 'Les Martin', synced_at: new Date().toISOString() });
const listOf = (type: PublicListType, over: Partial<SourceList> = {}): SourceList => ({
  type, source: 'cocon', ref: REF, name: 'Our Christmas baking', maker: 'Les Martin', about: 'What fills our kitchen.', count: 3, likes: null, follows: 38, updated_at: '2026-12-18T10:00:00Z', posters: [], photos: [], ...over,
});
const row = (rid: string, name: string) => ({ id: rid, name, total_minutes: 105, serves: 8, photo: null });
const item = (n: number, name: string, over: Partial<PublicGiftRow> = {}): PublicGiftRow => ({ id: id(n), name, price_cents: 4900, currency: 'USD', shop_url: 'https://www.kavehome.com/x', shop_name: 'Kave Home', tags: [], photo: null, ...over });
const ours = (rid: string, over: Partial<RecipeListItem>): RecipeListItem => ({
  id: rid, name: 'Ours', description: null, serves: 4, total_minutes: 30, cuisine: null, best_months: [], photo_path: null, created_by: gabriel.user_id, source: 'app', source_text: null,
  followed_from: null, followed_maker: null, saved_from: null, stepCount: 1, created_at: '2026-12-01T10:00:00Z', ingredientNames: [], variantCount: 0, ...over,
});
const recipePage = { type: 'recipe', list: listOf('recipe'), all: [HOUSE, SABLES, BUCHE], items: [row(HOUSE, 'Gingerbread house'), row(SABLES, 'Sablés de Noël'), row(BUCHE, 'Bûche au chocolat')] };
const giftPage = {
  type: 'gift', list: listOf('gift', { name: 'First flat', maker: 'Mia & Tom', count: 2 }), all: [id(21), id(22)],
  items: [item(21, 'Folding table', { tags: ['Kitchen'] }), item(22, 'Reading lamp', { shop_url: null, shop_name: null, price_cents: null })],
};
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

/** The function's answer, by op; a number is that status. */
let answers: Record<string, unknown>;
beforeEach(() => {
  h.width = 390;
  h.online = true;
  Object.assign(h.notifications, { supported: true, status: 'granted', prefs: { lists_on: true } });
  h.params = {};
  vi.clearAllMocks();
  answers = { browse: { season: [listOf('recipe')], popular: [], trakt: true }, preview: recipePage, follow: { list_id: FOLLOWED }, save_recipe: { recipe_id: id(50) }, recipe: fullRecipe };
  h.invoke.mockImplementation(async (_name: string, { body }: { body: { op: string } }) => {
    const a = answers[body.op];
    if (typeof a !== 'number') return { data: a, error: null };
    return { data: null, error: { context: new Response(JSON.stringify({ status: a === 404 ? 'not_found' : 'unavailable' }), { status: a }) } };
  });
  h.data.loadLists?.mockResolvedValue([own, { ...followed('gift'), follows_ref: id(99) }]);
  for (const k of ['loadTitles', 'loadTitleNames', 'loadTitleWatches', 'loadRecipeList', 'loadListRecipes', 'loadGiftNames']) h.data[k]?.mockResolvedValue([]);
  h.data.loadCalendarSettings?.mockResolvedValue({ homeTimeZone: 'Europe/Paris' });
  h.data.loadHiddenMakers?.mockResolvedValue(0);
  h.data.hideMaker?.mockResolvedValue(id(70));
  h.data.createGift?.mockResolvedValue({ id: id(60) });
  h.data.loadListNews?.mockResolvedValue(true);
  for (const k of ['setListNews', 'showMakers', 'deleteGift', 'makeListOurs', 'updateList']) h.data[k]?.mockResolvedValue(undefined);
});
afterEach(cleanup);

const show = (node: ReactNode) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
};
const asked = (op: string) => h.invoke.mock.calls.filter((c) => (c[1] as { body: { op: string } }).body.op === op).map((c) => (c[1] as { body: unknown }).body);

const preview = () => show(<FollowScreen kind="recipe" selected={{ source: 'cocon', ref: REF }} onSelect={vi.fn()} />);

describe('A recipe list before following it (FR-009)', () => {
  it('its recipes; a tick only on a saved one, + on the rest; + saves without following', async () => {
    h.data.loadRecipeList?.mockResolvedValue([ours(id(31), { saved_from: SABLES }), ours(id(32), { followed_from: BUCHE, followed_maker: 'Nora' })]);
    preview();
    expect(await screen.findByText('By Les Martin')).toBeTruthy();
    expect(screen.getByText(/^3 recipes · 38 follow · updated /)).toBeTruthy();
    expect(screen.getByText('Following shows its recipes in your Recipes and tells you when there are new ones. A copy makes them yours to change.')).toBeTruthy();
    expect(screen.getAllByText('1 h 45 · Serves 8')).toHaveLength(3);
    expect(await screen.findByRole('img', { name: 'Sablés de Noël saved' })).toBeTruthy();
    expect(screen.getByText('1 already in our recipes')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save Sablés de Noël to our recipes' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Save Bûche au chocolat to our recipes' })).toBeTruthy();
    expect(h.tracker.track).toHaveBeenCalledWith('follow_list_viewed', { source: 'cocon', type: 'recipe' });
    await expectAccessible();
    fireEvent.click(screen.getByRole('button', { name: 'Save Gingerbread house to our recipes' }));
    expect(await screen.findByText('Saved. It’s yours to change.')).toBeTruthy();
    expect(asked('save_recipe')).toEqual([{ op: 'save_recipe', recipe_id: HOUSE, language: 'en' }]);
    expect(h.tracker.track).toHaveBeenCalledWith('public_recipe_saved', { from: 'list' });
    expect(asked('follow')).toEqual([]);
    // A tap opens ours when we have it, the one before saving otherwise.
    for (const [name, to] of [['Gingerbread house', `/recipes/more/${HOUSE}`], ['Sablés de Noël', `/recipes/${id(31)}`], ['Bûche au chocolat', `/recipes/${id(32)}`]] as const) {
      fireEvent.click(screen.getByRole('link', { name: new RegExp(`^${name}`) }));
      expect(h.router.push).toHaveBeenLastCalledWith(to);
    }
  });

  it('a recipe that could not be saved says so; offline, Follow, Make a copy and + are off', async () => {
    answers.save_recipe = 503;
    preview();
    fireEvent.click(await screen.findByRole('button', { name: 'Save Gingerbread house to our recipes' }));
    expect(await screen.findByText("Couldn't save this recipe. Try again.")).toBeTruthy();
    cleanup();
    h.online = false;
    preview();
    for (const name of ['Follow', 'Make a copy', 'Save Gingerbread house to our recipes']) fireEvent.click(await screen.findByRole('button', { name }));
    expect(asked('follow').length + asked('copy').length).toBe(0);
    expect(asked('save_recipe')).toHaveLength(1);
  });

  it('FR-015: Hide goes back and can be undone; hidden makers can be shown again', async () => {
    preview();
    fireEvent.click(await screen.findByText('Hide Les Martin’s lists'));
    expect(await screen.findByText('You won’t see Les Martin’s lists any more')).toBeTruthy();
    expect(h.data.hideMaker).toHaveBeenCalledWith(expect.anything(), REF);
    expect(h.router.back).toHaveBeenCalled();
    expect(h.tracker.track).toHaveBeenCalledWith('public_maker_hidden', {});
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(h.data.showMakers).toHaveBeenCalledWith(expect.anything(), id(70)));
    cleanup();
    h.data.loadHiddenMakers?.mockResolvedValue(2);
    show(<FollowScreen kind="recipe" selected={null} onSelect={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Show the lists of 2 hidden families again' }));
    await waitFor(() => expect(h.data.showMakers).toHaveBeenLastCalledWith(expect.anything(), undefined));
    expect(h.tracker.track).toHaveBeenCalledWith('public_maker_shown', {});
  });

  it('no Hide on a Trakt list', async () => {
    answers.preview = { type: 'movie', list: listOf('movie', { source: 'trakt', ref: '77', maker: 'holly_jolly' }), all: [], items: [] };
    show(<FollowScreen kind="movie" selected={{ source: 'trakt', ref: '77' }} onSelect={vi.fn()} />);
    expect(await screen.findByText('Report this list')).toBeTruthy();
    expect(screen.queryByText(/^Hide /)).toBeNull();
  });
});

describe('A wish list before following it (FR-009)', () => {
  beforeEach(() => void (answers.preview = giftPage));

  it('its items with price and shop, its tags; + adds one to our own wish lists, and off again', async () => {
    preview();
    expect(await screen.findByText('$49 · Kave Home')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Kitchen' }));
    expect(screen.queryByText('Reading lamp')).toBeNull();
    await expectAccessible();
    fireEvent.click(screen.getByRole('button', { name: 'Add Folding table to one of our wish lists' }));
    const sheet = within(await screen.findByRole('dialog', { name: 'Add Folding table to…' }));
    expect(sheet.queryByText('Our Christmas baking')).toBeNull();
    fireEvent.click(await sheet.findByRole('button', { name: 'Add to For the flat' }));
    const on = await sheet.findByRole('button', { name: 'Added to For the flat' });
    expect(h.data.createGift).toHaveBeenCalledWith(
      expect.anything(), expect.any(String), own.id,
      expect.objectContaining({ name: 'Folding table', price_cents: 4900, shop_url: 'https://www.kavehome.com/x', tags: ['Kitchen'], photo_path: null, note: '' }),
    );
    fireEvent.click(on);
    await sheet.findByRole('button', { name: 'Add to For the flat' });
    expect(h.data.deleteGift).toHaveBeenCalledWith(expect.anything(), id(60));
    fireEvent.click(sheet.getByText('New list'));
    await waitFor(() => expect(h.router.push).toHaveBeenCalledWith('/lists/new?type=gift'));
    cleanup();
    // The new list takes the item, which never was in the address.
    h.params = { type: 'gift' };
    h.data.createList?.mockResolvedValue(own);
    show(<NewListRoute />);
    fireEvent.change(await screen.findByLabelText('Name'), { target: { value: 'For the flat' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create list' }));
    await waitFor(() => expect(h.router.replace).toHaveBeenCalledWith(`/lists/${own.id}`));
    expect(h.data.createGift).toHaveBeenLastCalledWith(expect.anything(), expect.any(String), own.id, expect.objectContaining({ name: 'Folding table' }));
  });
});

describe('A recipe before saving it (FR-009, FR-011, FR-016)', () => {
  it('who made it, its list and its book; no timer; Save opens our own', async () => {
    h.params = { ref: HOUSE };
    show(<PublicRecipeRoute />);
    expect(await screen.findByRole('heading', { name: 'Gingerbread house', level: 1 })).toBeTruthy();
    expect(screen.getByLabelText('Made by Les Martin')).toBeTruthy();
    expect(screen.getByLabelText('Source: La Cuisine de Mamie')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /edit|share/i })).toBeNull();
    await expectAccessible();
    fireEvent.click(screen.getByRole('button', { name: 'More servings' }));
    expect(screen.getByText(/^56\d g$/)).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: /^Steps/ }));
    expect(screen.getByText('10 min')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /timer/i })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'In the list Our Christmas baking. Open it' }));
    expect(h.router.push).toHaveBeenLastCalledWith(`/lists/follow/cocon/${REF}?kind=recipe`);
    fireEvent.click(screen.getByRole('button', { name: 'Save to our recipes' }));
    await waitFor(() => expect(h.router.replace).toHaveBeenCalledWith(`/recipes/${id(50)}`));
    expect(h.tracker.track).toHaveBeenCalledWith('public_recipe_saved', { from: 'preview' });
  });

  it('Report fills in the recipe and its list; one that is gone says so', async () => {
    h.params = { ref: HOUSE };
    show(<PublicRecipeRoute />);
    fireEvent.click(await screen.findByText('Report this recipe'));
    expect(h.tracker.track).toHaveBeenCalledWith('public_recipe_reported', {});
    expect(h.router.push).toHaveBeenCalledWith('/settings/help/write?topic=problem');
    cleanup();
    show(<HelpWriteRoute />);
    expect((await screen.findByLabelText<HTMLTextAreaElement>('What happened?')).value).toBe(`Report a recipe\nRecipe: Gingerbread house (${HOUSE})\nList: Our Christmas baking (${REF})\nReason: `);
    cleanup();
    answers.recipe = 404;
    show(<PublicRecipeRoute />);
    expect(await screen.findByText('This recipe isn’t shared any more.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save to our recipes' })).toBeNull();
  });
});

describe('A followed recipe list or wish list (FR-012–FR-014)', () => {
  it('a recipe list says whose it is, without Choose recipes', async () => {
    const theirs = ours(id(32), { name: 'Bûche', created_by: null, followed_from: BUCHE, followed_maker: 'Les Martin' });
    show(<RecipeListPage list={followed('recipe')} recipes={[theirs]} photoUrls={{}} members={[gabriel]} onRetry={vi.fn()} tracker={fakeTracker()} online onSettings={vi.fn()} onOpen={vi.fn()} onChoose={vi.fn()} />);
    expect(screen.getByText('Following · by Les Martin')).toBeTruthy();
    expect(screen.getByText('From Les Martin')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Choose recipes' })).toBeNull();
    await expectAccessible();
  });

  it('a wish list has nothing to add, change or delete', async () => {
    const gift = { id: id(41), list_id: FOLLOWED, name: 'Folding table', price_cents: 4900, currency: 'USD', shop_url: 'https://www.kavehome.com/x', shop_name: 'Kave Home', photo_path: null, note: '', most_wanted: false, chip_in: false, tags: [], created_by: null, created_at: '2026-12-15T10:00:00Z', source: 'app' } as unknown as StoredGift;
    show(<GiftList list={followed('gift')} gifts={[gift]} photoUrls={{}} tracker={fakeTracker()} today="2026-12-30" online onSettings={vi.fn()} onAdd={vi.fn()} onEdit={vi.fn()} onDelete={vi.fn()} />);
    expect(screen.getByText('Following · by Les Martin')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add an item' })).toBeNull();
    fireEvent.click(screen.getByRole('link', { name: /^Folding table/ }));
    const sheet = within(await screen.findByRole('dialog', { name: 'Folding table' }));
    expect(sheet.getByText(/^See it on/)).toBeTruthy();
    expect(sheet.queryByText('Edit item')).toBeNull();
    expect(sheet.queryByText('Delete item')).toBeNull();
  });

  it('settings: a recipe list’s own words, and no Who sees it', async () => {
    h.data.loadList?.mockResolvedValue(followed('recipe'));
    show(<ListSettingsPanel id={FOLLOWED} onClose={vi.fn()} leave={(go) => go()} />);
    expect(await screen.findByText('Made by Les Martin. Its name and recipes change only when they change them.')).toBeTruthy();
    expect(screen.queryByText('Who sees it')).toBeNull();
    expect(screen.getByText(/The ones you saved stay\.$/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Make it ours/ }));
    await waitFor(() => expect(h.tracker.track).toHaveBeenCalledWith('list_copied', { source: 'cocon', type: 'recipe', from: 'settings' }));
  });
});

// Spec 118: what's new in a followed list, on the phone.
describe('Notifications for a followed list', () => {
  const settings = async (type: 'recipe' | 'gift' = 'recipe') => {
    h.data.loadList?.mockResolvedValue(followed(type));
    show(<ListSettingsPanel id={FOLLOWED} onClose={vi.fn()} leave={(go) => go()} />);
    await screen.findByText(/^Made by Les Martin/);
  };
  const on = (name: string) => screen.getByRole('switch', { name }).getAttribute('aria-checked');

  it('FR-007: Follow asks, once it follows; Make a copy and a failed follow don’t', async () => {
    preview();
    fireEvent.click(await screen.findByRole('button', { name: 'Make a copy' }));
    await waitFor(() => expect(asked('copy')).toHaveLength(1));
    answers.follow = 503;
    fireEvent.click(await screen.findByRole('button', { name: 'Follow' }));
    expect(await screen.findByText("Couldn't follow this list. Try again.")).toBeTruthy();
    expect(h.notifications.maybeAsk).not.toHaveBeenCalled();
    answers.follow = { list_id: FOLLOWED };
    fireEvent.click(screen.getByRole('button', { name: 'Follow' }));
    await waitFor(() => expect(h.notifications.maybeAsk).toHaveBeenCalledWith('follow'));
  });

  it('FR-006: its own switch, in its kind’s words, saved at once', async () => {
    await settings();
    await waitFor(() => expect(on('Tell me about new recipes')).toBe('true'));
    expect(screen.getByText('At most one notification a day')).toBeTruthy();
    await expectAccessible();
    fireEvent.click(screen.getByRole('switch', { name: 'Tell me about new recipes' }));
    await waitFor(() => expect(h.tracker.track).toHaveBeenCalledWith('list_news_changed', { on: false }));
    expect(h.data.setListNews).toHaveBeenCalledWith(expect.anything(), FOLLOWED, false);
    expect(on('Tell me about new recipes')).toBe('false');
    cleanup();
    await settings('gift');
    expect(screen.getByRole('switch', { name: 'Tell me about new items' })).toBeTruthy();
  });

  it('a switch that couldn’t be saved says so and goes back', async () => {
    h.data.setListNews?.mockRejectedValue(new Error('offline'));
    await settings();
    await waitFor(() => expect(on('Tell me about new recipes')).toBe('true'));
    fireEvent.click(screen.getByRole('switch', { name: 'Tell me about new recipes' }));
    expect(await screen.findByText("Couldn't save. Try again.")).toBeTruthy();
    expect(on('Tell me about new recipes')).toBe('true');
    expect(h.tracker.track).not.toHaveBeenCalledWith('list_news_changed', expect.anything());
  });

  it('off in Notifications (or in iPhone Settings), it shows off, and the hint opens that page', async () => {
    for (const off of [{ prefs: { lists_on: false } }, { prefs: { lists_on: true }, status: 'denied' }]) {
      Object.assign(h.notifications, off);
      await settings();
      await waitFor(() => expect(h.data.loadListNews).toHaveBeenCalled());
      expect(on('Tell me about new recipes')).toBe('false');
      fireEvent.click(screen.getByRole('switch', { name: 'Tell me about new recipes' }));
      expect(h.data.setListNews).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole('link', { name: 'Turned off in Notifications' }));
      expect(h.router.push).toHaveBeenLastCalledWith('/settings/notifications');
      await expectAccessible();
      cleanup();
    }
  });

  it('isn’t there on the web, and waits for a connection', async () => {
    h.notifications.supported = false;
    await settings();
    expect(screen.queryByRole('switch')).toBeNull();
    expect(h.data.loadListNews).not.toHaveBeenCalled();
    cleanup();
    h.notifications.supported = true;
    h.online = false;
    await settings();
    fireEvent.click(await screen.findByRole('switch', { name: 'Tell me about new recipes' }));
    expect(h.data.setListNews).not.toHaveBeenCalled();
  });
});
