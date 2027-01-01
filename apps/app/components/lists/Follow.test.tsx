// Spec 112 in the app: Lists to follow (FR-003), a list before following it (FR-005), Add to a list
// (FR-008), a followed list and its settings (FR-007, FR-009), Public in the share sheet (115 FR-003), Report
// this list (FR-012, SC-006) and what each says when it can't.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, type ReactNode } from 'react';
import type { SourceList, TitleDetails } from '@cocon/schemas';
import type { StoredList, StoredTitle } from '@cocon/data';
import { expectAccessible } from '../../test/axe';
import { fakeTracker, family, gabriel, notFollowed } from '../../test/fakes';
import { render } from '../../test/render';

const h = vi.hoisted(() => ({
  width: 390,
  params: {} as Record<string, string>,
  router: { push: vi.fn(), replace: vi.fn(), back: vi.fn(), canGoBack: () => h.history, setParams: vi.fn(), dismissTo: vi.fn(), navigate: vi.fn() },
  invoke: vi.fn(),
  tracker: { track: vi.fn() },
  online: true,
  history: true,
  data: {} as Record<string, ReturnType<typeof vi.fn>>,
}));
vi.mock('react-native', async (actual) => ({ ...(await actual<typeof import('react-native')>()), useWindowDimensions: () => ({ width: h.width, height: 844, scale: 2, fontScale: 1 }) }));
vi.mock('expo-router', () => ({ router: h.router, useLocalSearchParams: () => h.params, usePathname: () => '/lists/follow', Redirect: ({ href }: { href: string }) => `Redirect to ${href}` }));
vi.mock('expo-linking', () => ({ createURL: (p: string) => `ourcocon://${p}` }));
vi.mock('expo-clipboard', () => ({ setStringAsync: vi.fn() }));
vi.mock('expo-crypto', () => ({ randomUUID: () => 'x' }));
vi.mock('expo-image-picker', () => ({}));
vi.mock('expo-image-manipulator', () => ({}));
vi.mock('../../lib/language', () => ({ useLanguage: () => ({ language: 'en' }) }));
vi.mock('../../lib/online', () => ({ useOnline: () => h.online }));
vi.mock('../RouteRail', () => ({ RouteRail: () => null }));
vi.mock('../../lib/app-details', () => ({ appDetails: () => ({}) }));
vi.mock('../../lib/list-share', async (actual) => ({ ...(await actual<typeof import('../../lib/list-share')>()), loadListShare: vi.fn(async () => null), stopListShare: vi.fn(async () => undefined), shareListLink: vi.fn(async () => 'copied') }));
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
    ['loadLists', 'loadList', 'loadTitles', 'loadTitle', 'loadTitleNames', 'loadTitleWatches', 'loadCalendarSettings', 'loadPublicFollowers', 'loadFollowedRecipeLink', 'setGiftListSettings', 'addTitle', 'removeTitle', 'deleteList', 'makeListOurs', 'setListPublic', 'takeFollowEnded', 'updateList', 'createList', 'loadHiddenMakers', 'hideMaker', 'showMakers', 'loadRecipeList', 'loadListRecipes', 'loadGiftNames', 'createGift', 'deleteGift'].map((k) => [k, vi.fn()]),
  );
  Object.assign(h.data, fakes);
  return { ...real, ...fakes };
});

const { FollowScreen } = await import('./FollowScreen');
const { MovieListScreen } = await import('./MovieListScreen');
const { useFollowedList } = await import('./use-follow');
const { useListsData } = await import('./use-lists');
const { ListSharePanel } = await import('./ListSharePanel');
const { ListSettingsPanel } = await import('./ListSettingsPanel');
const { ListsScreen } = await import('./ListsScreen');
const { useShareFollowedRecipe } = await import('./use-share-followed');
const { loadListShare, shareListLink, stopListShare } = await import('../../lib/list-share');
const { NewListSheet } = await import('./NewListSheet');
const { TitleScreen } = await import('./TitleScreen');
const { default: NewListRoute } = await import('../../app/lists/new');
const { default: FollowListsRoute } = await import('../../app/lists/follow/index');
const { default: FollowListRoute } = await import('../../app/lists/follow/[source]/[ref]');
const { HelpWriteRoute } = await import('../help/HelpWriteRoute');

const LIST = '00000000-0000-4000-8000-000000000001';
const FOLLOWED = '00000000-0000-4000-8000-000000000002';
const own: StoredList = {
  id: LIST, type: 'movie', name: 'Movie night', visibility: 'family', body: '', settings: {}, edited_by: gabriel.user_id, edited_at: '2026-12-16T10:00:00Z',
  edited_via_link: false, ...notFollowed, created_by: gabriel.user_id, created_at: '2026-12-15T10:00:00Z', source: 'app',
};
const followed: StoredList = { ...own, id: FOLLOWED, name: 'Christmas classics', follows_source: 'trakt', follows_ref: '77', follows_maker: 'holly_jolly', synced_at: new Date().toISOString() };
const details = (n: number, title: string): TitleDetails => ({
  tmdb_id: n, kind: 'movie', title, year: 2019, runtime_min: 96, seasons: null, genres: ['Family'], top_cast: [], director: null, overview: '', poster_path: null, trailer_youtube_key: null,
});
const klaus = details(1, 'Klaus');
const elf = details(2, 'Elf');
const trakt: SourceList = { type: 'movie', source: 'trakt', ref: '77', name: 'Christmas classics', maker: 'holly_jolly', about: 'For all ages.', count: 2, likes: 2400, follows: null, updated_at: '2026-12-18T10:00:00Z', posters: [], photos: [] };
const cocon: SourceList = { type: 'movie', source: 'cocon', ref: LIST.replace(/1$/, '9'), name: 'Friday film club', maker: 'The Nguyen cocon', about: null, count: 42, likes: null, follows: 120, updated_at: null, posters: [], photos: [] };

/** The function's answer, by op; a number is that status. */
let answers: Record<string, unknown>;
beforeEach(() => {
  h.width = 390;
  h.online = true;
  h.history = true;
  h.params = {};
  vi.clearAllMocks();
  answers = {
    browse: { season: [trakt], popular: [cocon], trakt: true },
    preview: { type: 'movie', list: trakt, all: [{ tmdb_id: 1, kind: 'movie' }, { tmdb_id: 2, kind: 'movie' }], items: [klaus, elf] },
    follow: { list_id: FOLLOWED },
    copy: { list_id: FOLLOWED },
    sync: { result: 'synced' },
    publish: { status: 'ok' },
  };
  h.invoke.mockImplementation(async (_name: string, { body }: { body: { op: string } }) => {
    const a = answers[body.op];
    if (typeof a !== 'number') return { data: a, error: null };
    return { data: null, error: { context: new Response(JSON.stringify({ status: a === 404 ? 'not_found' : 'unavailable' }), { status: a }) } };
  });
  vi.mocked(loadListShare).mockResolvedValue(null);
  h.data.loadLists?.mockResolvedValue([own]);
  h.data.loadList?.mockResolvedValue(followed);
  h.data.loadTitles?.mockResolvedValue([]);
  h.data.loadTitleNames?.mockResolvedValue([{ id: '00000000-0000-4000-8000-0000000000a1', list_id: LIST, tmdb_id: 1, kind: 'movie', title: 'Klaus', top_cast: [], director: null }]);
  h.data.loadTitleWatches?.mockResolvedValue([{ id: 'w', tmdb_id: 1, kind: 'movie', watched_on: '2026-12-01', who: [], created_by: gabriel.user_id }]);
  h.data.loadCalendarSettings?.mockResolvedValue({ homeTimeZone: 'Europe/Paris' });
  h.data.loadPublicFollowers?.mockResolvedValue({ [LIST]: { follows: 12, listed: true } });
  h.data.addTitle?.mockResolvedValue('00000000-0000-4000-8000-0000000000b1');
  for (const k of ['removeTitle', 'deleteList', 'makeListOurs', 'setListPublic', 'updateList']) h.data[k]?.mockResolvedValue(undefined);
  h.data.takeFollowEnded?.mockResolvedValue(true);
  h.data.loadHiddenMakers?.mockResolvedValue(0);
  for (const k of ['loadRecipeList', 'loadListRecipes', 'loadGiftNames']) h.data[k]?.mockResolvedValue([]);
});
afterEach(cleanup);

const show = (node: ReactNode) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
};
const asked = (op: string) => h.invoke.mock.calls.filter((c) => (c[1] as { body: { op: string } }).body.op === op).map((c) => (c[1] as { body: unknown }).body);

describe('Lists to follow (FR-003)', () => {
  it('season and popular cards with who made them; a card opens its list', async () => {
    const onSelect = vi.fn();
    show(<FollowScreen kind="movie" selected={null} onSelect={onSelect} />);
    expect(await screen.findByText('For the season')).toBeTruthy();
    expect(screen.getByText('holly_jolly · Trakt · 2 titles · ♥ 2.4k')).toBeTruthy();
    expect(screen.getByText('The Nguyen cocon · 42 titles · 120 follow')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Christmas classics, holly_jolly · Trakt · 2 titles · 2.4k likes' })).toBeTruthy();
    expect(screen.getByText('Lists made by Cocon families and by Trakt members.')).toBeTruthy();
    await expectAccessible();
    fireEvent.click(await screen.findByText('Friday film club'));
    expect(onSelect).toHaveBeenCalledWith(cocon);
  });

  it('Trakt down says so and keeps the Cocon lists; a search with nothing says so', async () => {
    answers.browse = { season: [], popular: [cocon], trakt: false };
    answers.search = { lists: [], trakt: true };
    show(<FollowScreen kind="movie" selected={null} onSelect={vi.fn()} />);
    expect(await screen.findByText("Couldn't reach Trakt. Lists from Cocon families still show.")).toBeTruthy();
    expect(screen.getByText('Friday film club')).toBeTruthy();
    expect(screen.queryByText('For the season')).toBeNull();
    fireEvent.change(screen.getByLabelText('Search movie lists to follow'), { target: { value: 'zzz' } });
    expect(await screen.findByText('No movie lists match “zzz”.', {}, { timeout: 3000 })).toBeTruthy();
    expect(asked('search')).toEqual([{ op: 'search', kind: 'movie', query: 'zzz', language: 'en' }]);
  });

  it('from 960: the column beside the first list, its titles as posters with a +, without counting it as opened', async () => {
    h.width = 1280;
    show(<FollowScreen kind="movie" selected={null} onSelect={vi.fn()} />);
    expect(await screen.findByRole('button', { name: 'Add Elf to one of your lists' })).toBeTruthy();
    expect(screen.getByText(/^2 titles · ♥ 2.4k .*1 already in your lists$/)).toBeTruthy();
    expect(screen.getByRole('link', { name: /^Christmas classics/ }).getAttribute('aria-current')).toBe('page');
    expect(h.tracker.track).not.toHaveBeenCalledWith('follow_list_viewed', expect.anything());
    await expectAccessible();
  });
});

describe('One kind at a time (spec 119)', () => {
  const recipes: SourceList = { ...cocon, type: 'recipe', name: 'Weeknight dinners' };
  const wishes: SourceList = { ...cocon, type: 'gift', name: 'First flat' };
  const kinds = [
    ['recipe', recipes, 'Recipe lists to follow', 'Search “lunchbox” or “Christmas”', 'Recipes from other families. Follow a list to have them in your Recipes, or copy it and make it yours.', 'Lists made by Cocon families.', 'recipe'],
    ['movie', cocon, 'Movie lists to follow', 'Search “Ghibli” or “road trip”', 'Films and series from other families and Trakt. Follow a list to keep it in your Lists, or copy it and make it yours.', 'Lists made by Cocon families and by Trakt members.', 'movie'],
    ['gift', wishes, 'Wish lists to follow', 'Search “new baby” or “camping”', 'Ideas from other families. Follow a list to keep it in your Lists, or copy it and make it yours.', 'Lists made by Cocon families.', 'wish'],
  ] as const;

  it.each(kinds)('FR-005, SC-001: %s has its own words, no chips, and asks for that kind only', async (kind, list, title, placeholder, intro, footer, word) => {
    answers.browse = { season: [], popular: [list], trakt: true };
    answers.search = { lists: [], trakt: true };
    h.params = { kind };
    show(<FollowListsRoute />);
    expect(await screen.findByText(list.name)).toBeTruthy();
    expect(screen.getByRole('heading', { name: title, level: 1 })).toBeTruthy();
    for (const text of [intro, footer]) expect(screen.getByText(text)).toBeTruthy();
    // FR-006, and no way to change kind here.
    expect(screen.queryByText('For the season')).toBeNull();
    for (const name of ['All', 'Recipes', 'Movies', 'Wishes']) expect(screen.queryByRole('button', { name })).toBeNull();
    const field = screen.getByLabelText(`Search ${title.toLowerCase()}`);
    expect(field.getAttribute('placeholder')).toBe(placeholder);
    await expectAccessible();
    fireEvent.change(field, { target: { value: 'zzz' } });
    expect(await screen.findByText(`No ${word} lists match “zzz”.`, {}, { timeout: 3000 })).toBeTruthy();
    expect([...asked('browse'), ...asked('search')].map((b) => (b as { kind: string }).kind)).toEqual([kind, kind]);
  });

  it.each(kinds)('nothing public yet: %s says how to be the first; only Movies says Trakt is down (SC-004)', async (kind, _list, _title, _placeholder, _intro, _footer, word) => {
    answers.browse = { season: [], popular: [], trakt: kind === 'movie' };
    show(<FollowScreen kind={kind} selected={null} onSelect={vi.fn()} />);
    expect(await screen.findByText(`No ${word} lists yet. Make one of yours public to be the first.`)).toBeTruthy();
    expect(screen.queryByText(/reach Trakt/)).toBeNull();
  });

  it.each([{}, { kind: 'all' }, { kind: 'notes' }] as Record<string, string>[])('FR-007: without a kind, the Lists tab: %o', (params) => {
    h.params = { from: 'lists_row', ...params };
    show(<FollowListsRoute />);
    expect(screen.getByText('Redirect to /lists')).toBeTruthy();
    expect(h.tracker.track).not.toHaveBeenCalled();
    expect(h.invoke).not.toHaveBeenCalled();
  });

  it('FR-008: a list opens over its kind’s page; Back returns to it, or opens it when there is nothing behind', async () => {
    h.params = { kind: 'movie' };
    show(<FollowListsRoute />);
    fireEvent.click(await screen.findByText('Friday film club'));
    expect(h.router.push).toHaveBeenLastCalledWith(`/lists/follow/cocon/${cocon.ref}?kind=movie`);
    cleanup();
    h.params = { source: 'cocon', ref: cocon.ref };
    answers.preview = { type: 'recipe', list: recipes, all: [], items: [] };
    show(<FollowListRoute />);
    expect(await screen.findByRole('heading', { name: 'Weeknight dinners', level: 1 })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(h.router.back).toHaveBeenCalledOnce();
    h.history = false;
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(h.router.replace).toHaveBeenLastCalledWith('/lists/follow?kind=recipe');
    cleanup();
    h.params = { source: 'trakt', ref: 'nope' };
    show(<FollowListRoute />);
    expect(screen.getByText('Redirect to /lists')).toBeTruthy();
  });

  it('FR-008: from 960, hiding a maker’s lists stays on the kind, with the search', async () => {
    h.width = 1280;
    h.data.hideMaker?.mockResolvedValue('x');
    answers.browse = { season: [], popular: [recipes], trakt: true };
    answers.search = { lists: [recipes], trakt: true };
    answers.preview = { type: 'recipe', list: recipes, all: [], items: [] };
    h.params = { kind: 'recipe', source: 'cocon', ref: cocon.ref };
    show(<FollowListsRoute />);
    fireEvent.change(await screen.findByLabelText('Search recipe lists to follow'), { target: { value: 'dinner' } });
    await waitFor(() => expect(asked('search')).toHaveLength(1), { timeout: 3000 });
    fireEvent.click(await screen.findByText('Hide The Nguyen cocon’s lists'));
    await waitFor(() => expect(h.router.setParams).toHaveBeenCalledWith({ source: undefined, ref: undefined }));
    expect(h.router.replace).not.toHaveBeenCalled();
    expect((screen.getByLabelText('Search recipe lists to follow') as HTMLInputElement).value).toBe('dinner');
  });

  it('FR-009: two columns from 600', async () => {
    const popular = [cocon, { ...cocon, ref: LIST.replace(/1$/, '8'), name: 'Studio Ghibli' }];
    answers.browse = { season: [], popular, trakt: true };
    // A phone has one card a line; from 600, two share it.
    for (const [width, sideBySide] of [[390, false], [768, true]] as const) {
      h.width = width;
      show(<FollowScreen kind="movie" selected={null} onSelect={vi.fn()} />);
      const [a, b] = (await screen.findAllByRole('listitem')).slice(0, 2);
      expect(a?.parentElement === b?.parentElement && a?.parentElement?.getAttribute('role') !== 'list').toBe(sideBySide);
      cleanup();
    }
  });

  it('FR-001, FR-002, FR-004: each way in opens the kind’s address, saying where from', async () => {
    let find: ReturnType<typeof useListsData>['onFindFollow'];
    const Ways = () => {
      const { onFindFollow } = useListsData();
      useEffect(() => {
        find = onFindFollow;
      });
      return null;
    };
    show(<Ways />);
    find?.('recipe', 'question');
    expect(h.router.push).toHaveBeenLastCalledWith('/lists/follow?kind=recipe&from=question');
    find?.('gift', 'lists_row');
    expect(h.router.push).toHaveBeenLastCalledWith('/lists/follow?kind=gift&from=lists_row');
    cleanup();
    h.params = { type: 'movie' };
    show(<NewListRoute />);
    fireEvent.click(await screen.findByText('Or follow a movie list'));
    expect(h.router.replace).toHaveBeenLastCalledWith('/lists/follow?from=new_list&kind=movie');
  });

  it('FR-009: from 960, a list opened by its address has its own kind beside it', async () => {
    h.width = 1280;
    answers.browse = { season: [], popular: [recipes], trakt: true };
    answers.preview = { type: 'recipe', list: { ...recipes, name: 'Soups' }, all: [], items: [] };
    h.params = { source: 'cocon', ref: cocon.ref };
    show(<FollowListRoute />);
    expect(await screen.findByRole('heading', { name: 'Recipe lists to follow' })).toBeTruthy();
    expect(await screen.findByText('Weeknight dinners')).toBeTruthy();
    expect(asked('browse')).toEqual([expect.objectContaining({ kind: 'recipe' })]);
    // Another one picked there says its kind, so the lists stay beside it while it loads.
    fireEvent.click(screen.getByText('Weeknight dinners'));
    expect(h.router.setParams).toHaveBeenLastCalledWith({ source: 'cocon', ref: cocon.ref, kind: 'recipe' });
    // One that can't be loaded has no kind: it shows alone, with Back.
    cleanup();
    vi.clearAllMocks();
    answers.preview = 404;
    show(<FollowListRoute />);
    expect(await screen.findByText('This list isn’t shared any more.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Back' })).toBeTruthy();
    expect(asked('browse')).toEqual([]);
  });
});

describe('A list before following it (FR-005)', () => {
  const preview = () => show(<FollowScreen kind="movie" selected={{ source: 'trakt', ref: '77' }} onSelect={vi.fn()} />);

  it('who made it, what we have already, and Follow, which then reads Following with Open', async () => {
    preview();
    expect(await screen.findByText('By holly_jolly on Trakt')).toBeTruthy();
    expect(await screen.findByText('In Movie night · watched')).toBeTruthy();
    expect(screen.getByText('1 already in your lists')).toBeTruthy();
    expect(screen.getByText(/Following keeps it in your Lists as holly_jolly made it/)).toBeTruthy();
    await expectAccessible();
    h.data.loadLists?.mockResolvedValue([own, followed]);
    fireEvent.click(screen.getByRole('button', { name: 'Follow' }));
    expect(await screen.findByText('Following. It’s in your Lists.')).toBeTruthy();
    expect(asked('follow')).toEqual([{ op: 'follow', source: 'trakt', ref: '77', language: 'en' }]);
    expect(h.tracker.track.mock.calls).toEqual([['follow_list_viewed', { source: 'trakt', type: 'movie' }], ['list_followed', { source: 'trakt', type: 'movie' }]]);
    fireEvent.click(screen.getByRole('link', { name: 'Open' }));
    expect(h.router.push).toHaveBeenCalledWith(`/lists/${FOLLOWED}`);
  });

  it('Make a copy says it is ours; failures say which one failed; a list that is gone says so', async () => {
    preview();
    fireEvent.click(await screen.findByRole('button', { name: 'Make a copy' }));
    expect(await screen.findByText('Copied. It’s yours to change.')).toBeTruthy();
    expect(h.tracker.track).toHaveBeenCalledWith('list_copied', { source: 'trakt', type: 'movie', from: 'preview' });
    answers.copy = 503;
    fireEvent.click(screen.getByRole('button', { name: 'Make a copy' }));
    expect(await screen.findByText("Couldn't copy this list. Try again.")).toBeTruthy();
    answers.follow = 503;
    fireEvent.click(screen.getByRole('button', { name: 'Follow' }));
    expect(await screen.findByText("Couldn't follow this list. Try again.")).toBeTruthy();
    answers.follow = 404;
    fireEvent.click(screen.getByRole('button', { name: 'Follow' }));
    expect(await screen.findByText('This list isn’t shared any more.')).toBeTruthy();
  });

  it('"+ n more" loads the rest', async () => {
    const all = Array.from({ length: 60 }, (_, i) => details(i + 1, `Film ${i + 1}`));
    h.invoke.mockImplementation(async (_: string, { body }: { body: { offset: number } }) => ({
      data: { type: 'movie', list: { ...trakt, count: 60 }, all: all.map((t) => ({ tmdb_id: t.tmdb_id, kind: t.kind })), items: all.slice(body.offset, body.offset + 50) },
      error: null,
    }));
    preview();
    fireEvent.click(await screen.findByText('+ 10 more'));
    expect(await screen.findByText('Film 60')).toBeTruthy();
    expect(screen.queryByText(/^\+ /)).toBeNull();
  });

  it('SC-006: Report this list opens Write to us with the list’s name, id and "Reason: " filled in', async () => {
    preview();
    fireEvent.click(await screen.findByText('Report this list'));
    expect(h.tracker.track).toHaveBeenCalledWith('list_reported', { source: 'trakt', type: 'movie' });
    // The name never goes in the address.
    expect(h.router.push).toHaveBeenCalledWith('/settings/help/write?topic=problem');
    cleanup();
    show(<HelpWriteRoute />);
    const field = await screen.findByLabelText<HTMLTextAreaElement>('What happened?');
    expect(field.value).toBe('Report a list\nList: Christmas classics (Trakt · 77)\nReason: ');
    cleanup();
    show(<HelpWriteRoute />);
    expect((await screen.findByLabelText<HTMLTextAreaElement>('What happened?')).value).toBe('');
  });

  it('FR-008: Add to a list: ours only, Add then Added, which takes it off again; New list takes the title along', async () => {
    h.data.loadLists?.mockResolvedValue([own, followed]);
    preview();
    fireEvent.click(await screen.findByRole('button', { name: 'Add Elf to one of your lists' }));
    const sheet = within(await screen.findByRole('dialog', { name: 'Add Elf to…' }));
    expect(sheet.queryByText('Christmas classics')).toBeNull();
    fireEvent.click(await sheet.findByRole('button', { name: 'Add to Movie night' }));
    const on = await sheet.findByRole('button', { name: 'Added to Movie night' });
    expect(on.getAttribute('aria-pressed')).toBe('true');
    expect(sheet.getByText('2 titles')).toBeTruthy();
    expect(h.data.addTitle).toHaveBeenCalledWith(expect.anything(), LIST, elf);
    expect(h.tracker.track).toHaveBeenCalledWith('follow_title_added', { source: 'trakt' });
    await expectAccessible();
    fireEvent.click(on);
    await sheet.findByRole('button', { name: 'Add to Movie night' });
    expect(h.data.removeTitle).toHaveBeenCalledWith(expect.anything(), '00000000-0000-4000-8000-0000000000b1');
    fireEvent.click(sheet.getByText('New list'));
    await waitFor(() => expect(h.router.push).toHaveBeenCalledWith('/lists/new?type=movie&add=movie:2&source=trakt'));
  });
});

describe('Offline, and the routes', () => {
  it('offline: Follow, Make a copy and + are off', async () => {
    h.online = false;
    show(<FollowScreen kind="movie" selected={{ source: 'trakt', ref: '77' }} onSelect={vi.fn()} />);
    for (const name of ['Follow', 'Make a copy', 'Add Elf to one of your lists']) expect((await screen.findByRole('button', { name })).getAttribute('aria-disabled') ?? 'true').toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Follow' }));
    expect(asked('follow')).toEqual([]);
  });

  it.each(['question', 'lists_row', 'new_list'])('opening Lists to follow says where from: %s', async (from) => {
    h.params = { from, kind: 'movie' };
    show(<FollowListsRoute />);
    expect(await screen.findByText('For the season')).toBeTruthy();
    expect(h.tracker.track.mock.calls).toEqual([['follow_lists_opened', { from, kind: 'movie' }]]);
  });

  it('spec 119: opened without saying from where, it isn’t counted', async () => {
    h.params = { kind: 'movie' };
    show(<FollowListsRoute />);
    expect(await screen.findByText('For the season')).toBeTruthy();
    expect(h.tracker.track).not.toHaveBeenCalled();
  });

  it('FR-008: the new list gets the title it was made for', async () => {
    h.params = { type: 'movie', add: 'movie:2', source: 'trakt' };
    h.data.createList?.mockResolvedValue(own);
    h.invoke.mockResolvedValue({ data: elf, error: null });
    show(<NewListRoute />);
    fireEvent.change(await screen.findByLabelText('Name'), { target: { value: 'Movie night' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create list' }));
    await waitFor(() => expect(h.router.replace).toHaveBeenCalledWith(`/lists/${LIST}`));
    expect(h.data.addTitle).toHaveBeenCalledWith(expect.anything(), LIST, elf);
    expect(h.tracker.track).toHaveBeenCalledWith('follow_title_added', { source: 'trakt' });
  });
});

describe('A followed list (FR-007)', () => {
  const stored = (n: number, title: string, new_at: string | null): StoredTitle => ({ ...details(n, title), id: `00000000-0000-4000-8000-0000000001${n}0`, list_id: FOLLOWED, created_by: null, created_at: '2026-12-15T10:00:00Z', source: 'app', new_at });
  // As the list's route has it: every kind of followed list syncs the same way.
  const Page = ({ list }: { list: StoredList }) => {
    useFollowedList(list);
    return <MovieListScreen id={FOLLOWED} list={list} onSettings={vi.fn()} />;
  };
  const page = (list: StoredList) => show(<Page list={list} />);

  it('says whose it is and what is new; no Share, no Add; not read again within 6 hours', async () => {
    h.data.loadTitles?.mockResolvedValue([stored(2, 'Elf', new Date().toISOString()), stored(3, 'Gremlins', null)]);
    page(followed);
    expect(await screen.findByText('New in this list')).toBeTruthy();
    expect(screen.getByText('Following · by holly_jolly')).toBeTruthy();
    expect(screen.getByText('Updates by itself · 1 new this week')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add a movie or series' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Share/ })).toBeNull();
    expect(asked('sync')).toEqual([]);
  });

  it('a title’s page has Add to a list, and no way to remove it', async () => {
    const t = stored(2, 'Elf', null);
    h.data.loadTitle?.mockResolvedValue(t);
    show(<TitleScreen listId={FOLLOWED} titleId={t.id} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Add to a list' }));
    expect(await screen.findByRole('dialog', { name: 'Add Elf to…' })).toBeTruthy();
    expect(screen.queryByText('Remove from the list')).toBeNull();
    expect(screen.queryByRole('button', { name: /^More/ })).toBeNull();
  });

  it('syncs when opened over 6 hours after the last time, then reads its titles again', async () => {
    page({ ...followed, synced_at: '2026-01-01T00:00:00Z' });
    await waitFor(() => expect(asked('sync')).toEqual([{ op: 'sync', list_id: FOLLOWED }]));
    await waitFor(() => expect(h.data.loadTitles?.mock.calls.length).toBeGreaterThan(1));
  });

  it('a list that is not shared any more says so once, to whoever is told first', async () => {
    page({ ...own, id: FOLLOWED, name: 'Christmas classics', follow_ended_at: '2026-12-20T10:00:00Z' });
    expect(await screen.findByText('Christmas classics isn’t shared any more, so it’s now your own copy.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add a movie or series' })).toBeTruthy();
    cleanup();
    h.data.takeFollowEnded?.mockResolvedValue(false);
    page({ ...own, id: FOLLOWED, name: 'Christmas classics', follow_ended_at: '2026-12-20T10:00:00Z' });
    await act(async () => Promise.resolve());
    expect(screen.queryByText(/isn’t shared any more/)).toBeNull();
  });

  it('FR-009: settings: Make it ours, See it on Trakt, Unfollow with Undo', async () => {
    const onClose = vi.fn();
    show(<ListSettingsPanel id={FOLLOWED} onClose={onClose} leave={(go) => go()} />);
    expect(await screen.findByText('Made by holly_jolly on Trakt. Its name and titles change only when they change them.')).toBeTruthy();
    expect(screen.queryByLabelText('Name')).toBeNull();
    expect(screen.getByRole('link', { name: 'See it on Trakt' })).toBeTruthy();
    await expectAccessible();
    fireEvent.click(screen.getByRole('button', { name: /^Make it ours/ }));
    expect(await screen.findByText('Copied. It’s yours to change.')).toBeTruthy();
    expect(h.tracker.track).toHaveBeenCalledWith('list_copied', { source: 'trakt', type: 'movie', from: 'settings' });
    expect(onClose).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Unfollow' }));
    expect(await screen.findByText('You no longer follow Christmas classics')).toBeTruthy();
    expect(h.data.deleteList).toHaveBeenLastCalledWith(expect.anything(), FOLLOWED);
    expect(h.tracker.track).toHaveBeenCalledWith('list_unfollowed', { source: 'trakt', type: 'movie' });
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(h.data.deleteList).toHaveBeenLastCalledWith(expect.anything(), FOLLOWED, false));
  });
});

describe('Public in Our Cocon (spec 115 FR-003, FR-004), with the list’s data', () => {
  it('the choice makes it public under the cocon’s name and has its titles checked', async () => {
    h.data.loadList?.mockResolvedValue(own);
    show(<ListSharePanel id={LIST} onClose={vi.fn()} />);
    const choice = await screen.findByRole('radio', { name: /^Public in Our Cocon/ });
    await waitFor(() => expect(choice.getAttribute('aria-disabled')).not.toBe('true'));
    fireEvent.click(choice);
    await waitFor(() => expect(h.data.setListPublic).toHaveBeenCalledWith(expect.anything(), LIST, { public: true, name: 'The Demanges', about: '', language: 'en' }));
    await waitFor(() => expect(asked('publish')).toEqual([{ op: 'publish', list_id: LIST }]));
    expect(h.tracker.track).toHaveBeenCalledWith('list_made_public', { type: 'movie' });
  });

  it('private again, after the followers question', async () => {
    h.data.loadList?.mockResolvedValue({ ...own, public: true, public_name: 'Film fans', public_about: 'Fridays' });
    show(<ListSharePanel id={LIST} onClose={vi.fn()} />);
    expect(await screen.findByText('Film fans')).toBeTruthy();
    await waitFor(() => expect(h.data.loadPublicFollowers).toHaveBeenCalled());
    await act(async () => void fireEvent.click(screen.getByRole('radio', { name: /^Only with the link/ })));
    expect(screen.getByText('12 families follow it. They keep their own copy.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Make it private' }));
    await waitFor(() => expect(h.tracker.track).toHaveBeenCalledWith('list_made_private', { type: 'movie' }));
    expect(h.data.setListPublic).toHaveBeenCalledWith(expect.anything(), LIST, { public: false });
    expect(asked('publish')).toEqual([]);
  });

  it('NC-29: an Only me list has no Share, unless it is public already', async () => {
    const onClose = vi.fn();
    h.data.loadList?.mockResolvedValue({ ...own, visibility: 'private' });
    show(<ListSharePanel id={LIST} onClose={onClose} />);
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    cleanup();
    onClose.mockClear();
    h.data.loadList?.mockResolvedValue({ ...own, visibility: 'private', public: true });
    show(<ListSharePanel id={LIST} onClose={onClose} />);
    expect((await screen.findByRole('radio', { name: /^Public in Our Cocon/ })).getAttribute('aria-checked')).toBe('true');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('List settings: Only me asks first for a public list, and has no Public card', async () => {
    h.data.loadList?.mockResolvedValue({ ...own, public: true });
    show(<ListSettingsPanel id={LIST} onClose={vi.fn()} leave={(go) => go()} />);
    await screen.findByText('List settings');
    await waitFor(() => expect(h.data.loadPublicFollowers).toHaveBeenCalled());
    expect(screen.queryByRole('switch')).toBeNull();
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Only me' })));
    expect(h.data.updateList).not.toHaveBeenCalled();
    expect(screen.getByText('12 families follow it. They keep their own copy. The link you shared will stop working.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Make it private' }));
    await waitFor(() => expect(h.data.updateList).toHaveBeenCalledWith(expect.anything(), LIST, { visibility: 'private' }));
    await waitFor(() => expect(h.tracker.track).toHaveBeenCalledWith('list_made_private', { type: 'movie' }));
  });
});

describe('What ends Public, and Share on a followed recipe (spec 115)', () => {
  it('FR-004: Gift list mode asks first for a public wish list, then makes it private', async () => {
    h.data.loadList?.mockResolvedValue({ ...own, type: 'gift', public: true, settings: { gift_mode: false } });
    show(<ListSettingsPanel id={LIST} onClose={vi.fn()} leave={(go) => go()} />);
    const mode = await screen.findByRole('switch', { name: 'Gift list mode' });
    await waitFor(() => expect(h.data.loadPublicFollowers).toHaveBeenCalled());
    await act(async () => void fireEvent.click(mode));
    expect(h.data.setGiftListSettings).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Keep it public' }));
    expect(h.data.setGiftListSettings).not.toHaveBeenCalled();
    await act(async () => void fireEvent.click(screen.getByRole('switch', { name: 'Gift list mode' })));
    fireEvent.click(screen.getByRole('button', { name: 'Make it private' }));
    await waitFor(() => expect(h.data.setGiftListSettings).toHaveBeenCalledWith(expect.anything(), LIST, { gift_mode: true }));
    await waitFor(() => expect(h.tracker.track).toHaveBeenCalledWith('list_made_private', { type: 'gift' }));
  });

  it('Stop sharing a public list counts as making it private', async () => {
    // Not once: the faked session has a new client at each render, so the link is loaded again.
    vi.mocked(loadListShare).mockResolvedValue({ token: 't', duration: 'none', expires_at: null, access: 'look', created_at: '2026-12-30T10:00:00Z', opened: { count: 0, names: [] } });
    h.data.loadList?.mockResolvedValue({ ...own, public: true, public_name: 'Film fans' });
    show(<ListSharePanel id={LIST} onClose={vi.fn()} />);
    const stop = await screen.findByRole('button', { name: 'Stop sharing' });
    await waitFor(() => expect(stop.getAttribute('aria-disabled')).not.toBe('true'));
    await act(async () => void fireEvent.click(stop));
    const ask = within(await screen.findByRole('alertdialog'));
    await act(async () => void fireEvent.click(ask.getByRole('button', { name: 'Stop sharing' })));
    expect(stopListShare).toHaveBeenCalledWith(expect.anything(), 't');
    expect(h.tracker.track).toHaveBeenCalledWith('list_made_private', { type: 'movie' });
  });

  it('a followed recipe sends its maker’s list, or says it’s gone or didn’t work', async () => {
    const Share = () => {
      const share = useShareFollowedRecipe();
      return <button onClick={() => void share('r1')}>Send</button>;
    };
    show(<Share />);
    const send = () => act(async () => void fireEvent.click(screen.getByText('Send')));
    h.data.loadFollowedRecipeLink?.mockResolvedValueOnce({ name: 'Baking', token: 't' });
    await send();
    expect(shareListLink).toHaveBeenCalledWith('Baking', 't');
    expect(screen.getByText('Link copied')).toBeTruthy();
    h.data.loadFollowedRecipeLink?.mockResolvedValueOnce(null);
    await send();
    expect(screen.getByText('This list isn’t shared any more.')).toBeTruthy();
    h.data.loadFollowedRecipeLink?.mockRejectedValueOnce(new Error('down'));
    await send();
    expect(screen.getByText('Couldn’t share it. Try again.')).toBeTruthy();
    expect(shareListLink).toHaveBeenCalledOnce();
  });
});

describe('Ways in (FR-004) and the Lists tab', () => {
  const tab = (over: Partial<Parameters<typeof ListsScreen>[0]> = {}) => {
    const props: Parameters<typeof ListsScreen>[0] = {
      lists: [{ ...own, public: true }, followed], groceries: { toBuy: 0, names: [], shopper: null }, pins: [], members: [gabriel], me: gabriel.user_id ?? '', tracker: fakeTracker(),
      titles: new Map([[LIST, ['Klaus']], [FOLLOWED, ['Klaus', 'Elf']]]), watched: new Map([[FOLLOWED, 1]]), followers: { [LIST]: 12 }, onFindFollow: vi.fn(),
      onOpen: vi.fn(), onNew: vi.fn(), onPin: vi.fn(), onShare: vi.fn(), onSettings: vi.fn(), onDelete: vi.fn(), ...over,
    };
    render(<ListsScreen {...props} />);
    return props;
  };

  it('row details, the way in, and a followed list’s menu: Unfollow, no Share', async () => {
    const props = tab();
    expect(screen.getByText('Public · 1 title · 12 families follow')).toBeTruthy();
    expect(screen.getByText('Following · 2 titles · 1 watched')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Find lists to follow, Recipes, movies, wish lists…' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'More for Christmas classics' }));
    const menu = within(screen.getByRole('dialog', { name: 'Christmas classics' }));
    expect(menu.queryByText('Share')).toBeNull();
    expect(menu.queryByText('Delete list')).toBeNull();
    fireEvent.click(menu.getByRole('button', { name: 'Unfollow' }));
    expect(props.onDelete).toHaveBeenCalledWith(expect.objectContaining({ key: FOLLOWED }));
    await expectAccessible();
  });

  it('New list offers it for every kind but Notes, and says which', () => {
    const onFollow = vi.fn();
    render(<NewListSheet online recipes={{ list: [], photoUrls: {} }} onCreateRecipes={vi.fn()} onCreate={vi.fn()} onClose={vi.fn()} onFollow={onFollow} />);
    fireEvent.click(screen.getByText('Notes'));
    expect(screen.queryByText(/^Or follow a/)).toBeNull();
    for (const [name, kind, row, hint] of [['Movies & series', 'movie', 'Or follow a movie list', 'Ghibli, Christmas, Oscar winners…'], ['Recipes', 'recipe', 'Or follow a recipe list', 'Weeknight dinners, lunchboxes…'], ['Wish list', 'gift', 'Or follow a wish list', 'First flat, new baby, camping…']] as const) {
      fireEvent.click(screen.getByText(name));
      fireEvent.click(screen.getByRole('link', { name: `${row}, ${hint}` }));
      expect(onFollow).toHaveBeenLastCalledWith(kind);
    }
  });
});
