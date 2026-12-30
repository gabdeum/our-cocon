import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { BrowseResult, FollowedPhotos, ListSourcesRequest, MoreRecipesResult, SearchListsResult, SEASONS_TO_FOLLOW, seasonToFollow, SourceListPage, type SourceList } from '../../packages/schemas/list-sources';
import { TitleDetails } from '../../packages/schemas/movies';
import { PHOTO_SECONDS } from '../../supabase/functions/_shared/photo-links';
import { handle, readTraktList, TRAKT_API, type Deps } from '../../supabase/functions/list-sources/handler';
import { TMDB_API } from '../../supabase/functions/titles/handler';

// Spec 112: the list-sources function (supabase/functions/list-sources), with a fake Trakt, TMDB and
// database. The answers are shaped like Trakt's documentation.
const CLIENT_ID = 'fake-trakt-client-id';
const SERVICE = 'service-key';
const NOW = Date.parse('2026-12-22T12:00:00Z');
const COCON_ID = '11111111-1111-4111-8111-111111111111';
const LIST_ID = '22222222-2222-4222-8222-222222222222';

const rawList = (id: number, over: object = {}) => ({
  name: `List ${id}`, description: 'A line.', privacy: 'public', type: 'personal', likes: 100, item_count: 60, updated_at: '2026-12-01T10:00:00.000Z',
  ids: { trakt: id, slug: `list-${id}` }, user: { username: 'holly', name: 'Holly' }, ...over,
});
const item = (tmdb: number | null, type: 'movie' | 'show' = 'movie') => ({ rank: 1, type, [type]: { title: `Film ${tmdb}`, year: 2001, ids: { trakt: 1, tmdb } } });
const cocon = (over: Partial<SourceList> = {}): SourceList => ({ type: 'movie', source: 'cocon', ref: COCON_ID, name: 'Friday film club', maker: 'The Demange cocon', about: null, count: 5, likes: null, follows: 3, updated_at: '2026-12-01T10:00:00+00:00', posters: ['/a.jpg'], photos: [], ...over });

const filmPage = (body: unknown) => SourceListPage.options[0].parse(body);

type Route = (url: URL) => { status?: number; body?: unknown; pages?: number } | 'down';
function setup(routes: Record<string, Route> = {}, db: Record<string, (args: Record<string, unknown>) => unknown> = {}, over: Partial<Deps> = {}) {
  const cache = new Map<string, unknown>();
  /** What storage holds, by `<bucket>/<path>`. */
  const files = new Map<string, string>();
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  const run = async (fn: string, args: Record<string, unknown>) => {
    calls.push({ fn, args });
    if (db[fn]) return db[fn](args);
    if (fn === 'blocked_texts') return (args.p_texts as string[]).map((t) => /shit/i.test(t));
    return fn === 'find_public_lists' ? [] : null;
  };
  const fetch = vi.fn(async (target: string, _init: RequestInit) => {
    const url = new URL(target);
    if (target.startsWith(TMDB_API)) {
      const [, , kind, id] = url.pathname.split('/');
      const custom = routes[`tmdb:${id}`]?.(url);
      if (custom === 'down') throw new TypeError('refused');
      if (custom) return Response.json(custom.body ?? {}, { status: custom.status ?? 200 });
      return Response.json({ id: Number(id), [kind === 'tv' ? 'name' : 'title']: `Film ${id}`, overview: '', poster_path: `/p${id}.jpg`, genres: [] });
    }
    const got = routes[url.pathname]?.(url) ?? { status: 404 };
    if (got === 'down') throw new TypeError('refused');
    return Response.json(got.body ?? {}, { status: got.status ?? 200, headers: { 'X-Pagination-Page-Count': String(got.pages ?? 1) } });
  });
  const deps: Deps = {
    traktClientId: CLIENT_ID,
    serviceKey: SERVICE,
    now: () => NOW,
    rules: { titlesMin: 5, titlesMax: 500, likesMin: 25, page: 50, syncAfterHours: 6, season: (m) => ((season) => (season ? SEASONS_TO_FOLLOW[season] : null))(seasonToFollow(m)) },
    film: {
      key: 'fake-tmdb-key',
      checkDetails: (v) => (TitleDetails.safeParse(v).success ? (v as never) : null),
      cacheGet: async (key) => cache.get(key) ?? null,
      cachePut: async (key, body) => void cache.set(key, body),
      fetch,
    },
    parse: (body) => {
      const r = ListSourcesRequest.safeParse(body);
      return r.success ? r.data : null;
    },
    allow: async (jwt) => (jwt === 'member' ? { allowed: true, user: 'user-1' } : null),
    asMember: (_jwt, fn, args) => run(fn, args),
    asServer: run,
    cacheGet: async (key) => cache.get(key) ?? null,
    cachePut: async (key, body) => void cache.set(key, body),
    fetch,
    photo: async (bucket, path) => {
      const file = files.get(`${bucket}/${path}`);
      return file ? { body: new Blob([file]).stream(), type: 'image/jpeg' } : null;
    },
    copyPhoto: async (bucket, from, to) => {
      const file = files.get(`${bucket}/${from}`);
      if (file === 'busy') throw new Error('later');
      if (file) files.set(`${bucket}/${to}`, file);
      return file !== undefined;
    },
    ...over,
  };
  const call = async (body: unknown, token = 'member') => {
    const res = await handle(new Request('http://kong/functions/v1/list-sources', { method: 'POST', headers: token ? { Authorization: `Bearer ${token}` } : {}, body: JSON.stringify(body) }), deps);
    return { status: res.status, text: await res.clone().text(), body: await res.json() };
  };
  const open = (link: string, over: Partial<Deps> = {}) => handle(new Request(`http://kong${link}`), { ...deps, ...over });
  return { call, open, files, deps, calls, fetch, cache, traktCalls: () => fetch.mock.calls.filter(([url]) => url.startsWith(TRAKT_API)) };
}
const follow = { op: 'follow', source: 'trakt', ref: '42', language: 'fr' };

describe('browse and search (FR-002, FR-003)', () => {
  const routes = {
    '/lists/trending': () => ({ body: [
      { like_count: 5, list: rawList(1) },
      { like_count: 5, list: rawList(2, { likes: 24 }) },
      { like_count: 5, list: rawList(3, { likes: 0, type: 'official' }) },
      { like_count: 5, list: rawList(4, { item_count: 4 }) },
      { like_count: 5, list: rawList(5, { name: 'Shit films' }) },
      { like_count: 5, list: rawList(6, { privacy: 'private' }) },
    ] }),
    '/lists/popular': () => ({ body: [{ list: rawList(1) }] }),
    '/lists/1/items/movie,show': () => ({ body: [item(7), item(8)] }),
    '/lists/3/items/movie,show': () => ({ body: [item(9)] }),
    '/search/list': (url: URL) => ({ body: [{ type: 'list', list: rawList(url.searchParams.get('query') === 'Christmas' ? 10 : 11) }] }),
  };

  it('Popular mixes Cocon and Trakt: 25 likes or Trakt’s own, 5 titles, no blocked word', async () => {
    const t = setup(routes, { find_public_lists: () => [cocon()] });
    const { status, body } = await t.call({ op: 'browse', month: 5, language: 'en', kind: 'all' });
    expect(status).toBe(200);
    const got = BrowseResult.parse(body);
    expect(got.popular.map((l) => [l.source, l.name, l.maker])).toEqual([['cocon', 'Friday film club', 'The Demange cocon'], ['trakt', 'List 1', 'holly'], ['trakt', 'List 3', null]]);
    expect(got.popular[1]?.posters).toEqual(['/p7.jpg', '/p8.jpg']);
    expect(got).toMatchObject({ season: [], trakt: true });
  });

  it('For the season follows the month', async () => {
    const t = setup(routes);
    const got = BrowseResult.parse((await t.call({ op: 'browse', month: 12, language: 'en', kind: 'all' })).body);
    expect(got.season.map((l) => l.ref)).toEqual(['10']);
    expect(t.calls.find((c) => c.args.p_terms)?.args.p_terms).toEqual(['christmas', 'noel', 'navidad']);
  });

  it('a cut never leaves half an emoji or a control character, which the database refuses', () => {
    const list = readTraktList(rawList(1, { name: `${'a'.repeat(78)}😀😀`, description: `a\u0000b\ud83d ${'x'.repeat(494)}😀😀` }));
    expect(list?.name).toBe(`${'a'.repeat(78)}…`);
    expect(list?.about).toMatch(/^a b x+…$/);
    expect(list?.about?.length).toBeLessThanOrEqual(500);
  });

  it('asks Trakt once for the same lists', async () => {
    const t = setup(routes);
    await t.call({ op: 'browse', month: 5, language: 'en', kind: 'all' });
    const before = t.traktCalls().length;
    await t.call({ op: 'browse', month: 5, language: 'en', kind: 'all' });
    expect(t.traktCalls().length).toBe(before);
  });

  it('with Trakt down, or no client id, Cocon lists still show', async () => {
    for (const over of [{}, { traktClientId: '' }]) {
      const t = setup({ '/lists/trending': () => 'down' as const, '/search/list': () => ({ status: 502 }) }, { find_public_lists: () => [cocon()] }, over);
      expect((await t.call({ op: 'browse', month: 12, language: 'en', kind: 'all' })).body).toMatchObject({ trakt: false, popular: [{ source: 'cocon' }] });
      expect((await t.call({ op: 'search', query: 'film', language: 'en', kind: 'all' })).body).toMatchObject({ trakt: false, lists: [{ source: 'cocon' }] });
    }
  });

  it('a search asks both with its words', async () => {
    const t = setup(routes);
    const got = SearchListsResult.parse((await t.call({ op: 'search', query: 'Studio  Ghibli', language: 'en', kind: 'all' })).body);
    expect(got.lists.map((l) => l.ref)).toEqual(['11']);
    expect(t.calls.find((c) => c.fn === 'find_public_lists')?.args.p_words).toEqual(['studio', 'ghibli']);
  });
});

describe('a list’s page (FR-005)', () => {
  it('a Trakt list: every title’s id, 50 rows at a time, one without a TMDB id skipped', async () => {
    const page = (n: number) => Array.from({ length: 100 }, (_, i) => item((n - 1) * 100 + i + 1, i % 2 ? 'show' : 'movie'));
    const t = setup({ '/lists/42': () => ({ body: rawList(42) }), '/lists/42/items/movie,show': (url) => ({ pages: 2, body: url.searchParams.get('page') === '1' ? page(1) : [...page(2).slice(0, 19), item(null)] }) });
    const first = filmPage((await t.call({ op: 'preview', source: 'trakt', ref: '42', language: 'en', offset: 0, v: 2 })).body);
    expect([first.list.count, first.all.length, first.items.length, first.items[1]?.kind]).toEqual([119, 119, 50, 'series']);
    const last = filmPage((await t.call({ op: 'preview', source: 'trakt', ref: '42', language: 'en', offset: 100, v: 2 })).body);
    expect(last.items.map((x) => x.tmdb_id)).toEqual(Array.from({ length: 19 }, (_, i) => 101 + i));
  });

  it('a Trakt list Lists to follow wouldn’t show can’t be opened, followed or copied by its address', async () => {
    for (const over of [{ likes: 24 }, { item_count: 4 }]) {
      const t = setup({ '/lists/42': () => ({ body: rawList(42, over) }), '/lists/42/items/movie,show': () => ({ body: [item(1)] }) });
      for (const op of ['follow', 'copy']) expect((await t.call({ ...follow, op })).status).toBe(404);
      expect((await t.call({ op: 'preview', source: 'trakt', ref: '42', language: 'en', offset: 0, v: 2 })).status).toBe(404);
      expect(t.calls.some((c) => c.fn === 'save_source_list')).toBe(false);
    }
  });

  it('a Cocon list that isn’t shared any more is not found', async () => {
    expect((await setup().call({ op: 'preview', source: 'cocon', ref: COCON_ID, language: 'en', offset: 0, v: 2 })).status).toBe(404);
  });
});

describe('follow and copy (FR-006, FR-010)', () => {
  const routes = { '/lists/42': () => ({ body: rawList(42) }), '/lists/42/items/movie,show': () => ({ body: [item(1), item(2), item(3)] }) };

  it('a Trakt list is written by the database, for the caller, without adult titles', async () => {
    const t = setup({ ...routes, 'tmdb:2': () => ({ body: { id: 2, title: 'Film 2', adult: true } }) }, { save_source_list: () => LIST_ID });
    expect((await t.call(follow)).body).toEqual({ list_id: LIST_ID });
    const args = t.calls.find((c) => c.fn === 'save_source_list')?.args;
    expect(args).toMatchObject({ p_user: 'user-1', p_mode: 'follow', p_source: 'trakt', p_ref: '42', p_language: 'fr', p_name: 'List 42', p_maker: 'holly' });
    expect((args?.p_titles as { tmdb_id: number }[]).map((x) => x.tmdb_id)).toEqual([1, 3]);
  });

  it('nothing is written when the film database can’t be reached', async () => {
    const t = setup({ ...routes, 'tmdb:3': () => 'down' }, { save_source_list: () => LIST_ID });
    expect((await t.call(follow)).status).toBe(503);
    expect(t.calls.some((c) => c.fn === 'save_source_list')).toBe(false);
  });

  it('a read-only family is told so, as the database says it (spec 095)', async () => {
    const t = setup({}, { save_source_list: () => { throw { code: '42501', message: 'read_only', hint: 'read_only' }; } });
    expect(await t.call({ op: 'follow', source: 'cocon', ref: COCON_ID, language: 'en' })).toMatchObject({ status: 403, body: { hint: 'read_only' } });
  });

  it('a Cocon list sends only its id; one no longer shared is not found', async () => {
    const t = setup();
    expect((await t.call({ op: 'copy', source: 'cocon', ref: COCON_ID, language: 'en' })).status).toBe(404);
    expect(t.calls.at(-1)?.args).toEqual({ p_user: 'user-1', p_mode: 'copy', p_source: 'cocon', p_ref: COCON_ID, p_language: 'en' });
  });
});

describe('sync (FR-006)', () => {
  const routes = { '/lists/42': () => ({ body: rawList(42) }), '/lists/42/items/movie,show': () => ({ body: [item(1)] }) };
  const followed = (hours: number, over: object = {}) => ({ followed_list: () => ({ source: 'trakt', ref: '42', language: 'en', writable: true, synced_at: new Date(NOW - hours * 3_600_000).toISOString(), ...over }) });
  const sync = { op: 'sync', list_id: LIST_ID };

  it('a list opened 6 hours after its last sync is read again, not before', async () => {
    const fresh = setup(routes, followed(5));
    expect((await fresh.call(sync)).body).toEqual({ result: 'fresh' });
    expect(fresh.fetch).not.toHaveBeenCalled();
    const t = setup(routes, followed(7));
    expect((await t.call(sync)).body).toEqual({ result: 'synced' });
    expect(t.calls.at(-1)).toMatchObject({ fn: 'sync_trakt_followers', args: { p_ref: '42', p_language: 'en', p_titles: [{ tmdb_id: 1 }] } });
  });

  it('a read-only family’s list and a Cocon list aren’t read', async () => {
    expect((await setup(routes, followed(7, { writable: false })).call(sync)).body).toEqual({ result: 'fresh' });
    const late = setup(routes, followed(7, { source: 'cocon' }));
    expect((await late.call(sync)).body).toEqual({ result: 'synced' });
    expect(late.calls.at(-1)).toEqual({ fn: 'sync_cocon_follow', args: { p_list: LIST_ID } });
  });

  it('a list Trakt has no more ends for its followers; Trakt or TMDB down changes nothing', async () => {
    const gone = setup({}, followed(7));
    expect((await gone.call(sync)).body).toEqual({ result: 'ended' });
    expect(gone.calls.at(-1)).toEqual({ fn: 'end_trakt_follows', args: { p_ref: '42' } });
    for (const down of [{ '/lists/42': () => 'down' as const }, { '/lists/42': routes['/lists/42'] }, { ...routes, '/lists/42/items/movie,show': () => ({ body: { error: 'x' } }) }, { ...routes, 'tmdb:1': () => ({ status: 500 }) }]) {
      const t = setup(down, followed(7));
      expect((await t.call(sync)).status).toBe(503);
      expect(t.calls.some((c) => /sync_|end_/.test(c.fn))).toBe(false);
    }
  });

  it('the nightly job syncs what is due, 8 lists at a time, with the service key only', async () => {
    const due = Array.from({ length: 9 }, () => ({ ref: '42', language: 'en' }));
    const t = setup(routes, { trakt_follows_due: () => due, sync_cocon_follows: () => 2 });
    expect((await t.call({ op: 'sync_due' })).status).toBe(401);
    expect(t.calls).toEqual([]);
    expect((await t.call({ op: 'sync_due' }, SERVICE)).body).toEqual({ cocon: 2, trakt: 8, left: true });
    const down = setup({ '/lists/42': () => 'down' }, { trakt_follows_due: () => due });
    expect((await down.call({ op: 'sync_due' }, SERVICE)).body).toEqual({ cocon: 0, trakt: 0, left: false });
  });

  it('one list that fails goes to the back and doesn’t stop the others; a full page of followers is called again', async () => {
    const t = setup({ ...routes, '/lists/7': () => ({ body: rawList(7) }), '/lists/7/items/movie,show': () => ({ body: [item(1)] }) }, {
      trakt_follows_due: () => [{ ref: '7', language: 'en' }, { ref: '42', language: 'en' }],
      sync_trakt_followers: (a) => {
        if (a.p_ref === '7') throw new Error('refused');
        return 100;
      },
      unverified_titles: () => {
        throw new Error('refused');
      },
    });
    expect((await t.call({ op: 'sync_due' }, SERVICE)).body).toEqual({ cocon: 0, trakt: 1, left: true });
    expect(t.calls.filter((c) => c.fn === 'trakt_sync_failed').map((c) => c.args)).toEqual([{ p_ref: '7', p_language: 'en' }]);
  });
});

describe('publish', () => {
  it('only for a public list the caller has, and asks the film database about the titles that need it', async () => {
    const t = setup({}, { public_list_followers: () => [{ list_id: LIST_ID, follows: 0 }], unverified_titles: () => [{ list_id: LIST_ID, language: 'fr', tmdb_id: 6, kind: 'movie' }] });
    expect((await t.call({ op: 'publish', list_id: COCON_ID })).status).toBe(404);
    expect((await t.call({ op: 'publish', list_id: LIST_ID })).status).toBe(200);
    expect(t.fetch.mock.calls[0]?.[0]).toContain('language=fr');
    expect(t.calls.at(-1)).toMatchObject({ fn: 'verify_titles', args: { p_list: LIST_ID, p_titles: [{ tmdb_id: 6, title: 'Film 6' }] } });
  });
});

describe('who may call, and Trakt’s client id (SC-001)', () => {
  it('members, within their calls, with a request it knows', async () => {
    const t = setup();
    expect((await t.call(follow, '')).status).toBe(401);
    expect((await t.call(follow, 'stranger')).status).toBe(401);
    expect((await setup({}, {}, { allow: async () => ({ allowed: false, user: 'user-1' }) }).call(follow)).status).toBe(429);
    for (const body of [null, { ...follow, ref: '../users' }, { ...follow, ref: '42?x=1' }, { ...follow, ref: COCON_ID }, { ...follow, source: 'cocon' }, { op: 'browse', month: 13, language: 'en' }, { ...follow, p_user: 'x' }]) expect((await t.call(body)).status).toBe(400);
    expect(t.fetch).not.toHaveBeenCalled();
  });

  it('goes to Trakt in a header, and never into an answer, an address or the app', async () => {
    const t = setup({ '/lists/42': () => ({ body: rawList(42) }), '/lists/42/items/movie,show': () => ({ body: [item(1)] }) }, { save_source_list: () => LIST_ID });
    const answers = await Promise.all([t.call({ op: 'browse', month: 12, language: 'en', kind: 'all' }), t.call({ op: 'preview', source: 'trakt', ref: '42', language: 'en', offset: 0, v: 2 }), t.call(follow)]);
    expect(answers.map((a) => a.text).join()).not.toContain(CLIENT_ID);
    for (const [url, init] of t.fetch.mock.calls) {
      expect(url).not.toContain(CLIENT_ID);
      expect(JSON.stringify(init.headers).includes(CLIENT_ID)).toBe(url.startsWith(`${TRAKT_API}/`));
    }
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        if (name === 'node_modules' || name.startsWith('.')) continue;
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else if (/\.(ts|tsx|js|json)$/.test(name) && /TRAKT_CLIENT_ID|api\.trakt\.tv/.test(readFileSync(path, 'utf8'))) hits.push(path);
      }
    };
    walk(join(__dirname, '../../apps/app'));
    expect(hits).toEqual([]);
  });
});

describe('spec 115: recipes and wish lists', () => {
  const FAMILY = 'fa111111-1111-4111-8111-111111111111';
  const LEEK = '33333333-3333-4333-8333-333333333333';
  const FILE = '44444444-4444-4444-8444-444444444444.jpg';
  const STEP = '55555555-5555-4555-8555-555555555555.jpg';
  const masked = (id: string, file = FILE) => `${id}/${id}/${file}`;
  const recipes = (over: Partial<SourceList> = {}) => cocon({ type: 'recipe', name: 'Weeknight dinners', count: 60, posters: [], photos: [masked(LEEK)], ...over });
  const rows = Array.from({ length: 60 }, (_, i) => ({ id: i === 0 ? LEEK : `33333333-3333-4333-8333-3333333334${String(i).padStart(2, '0')}`, name: `Recipe ${i}`, total_minutes: 30, serves: 4, photo: i === 0 ? masked(LEEK) : null }));
  // Public right now, as the database says it.
  const folders = { public_photo_folders: (a: Record<string, unknown>) => (a.p_ids as string[]).filter((id) => id === LEEK || id === COCON_ID).map((id) => ({ id, family_id: FAMILY })) };

  it('browses one kind or all of them; Trakt only has movies', async () => {
    const t = setup({ '/lists/trending': () => ({ body: [{ list: rawList(1) }] }), '/lists/popular': () => ({ body: [] }) }, { find_public_lists: () => [recipes()], ...folders });
    const all = BrowseResult.parse((await t.call({ op: 'browse', month: 5, language: 'en', kind: 'all' })).body);
    expect(all.popular.map((l) => l.type)).toEqual(['recipe', 'movie']);
    expect(t.calls.find((c) => c.fn === 'find_public_lists')?.args).toEqual({ p_limit: 10 });
    const before = t.traktCalls().length;
    const one = BrowseResult.parse((await t.call({ op: 'browse', month: 12, language: 'en', kind: 'recipe' })).body);
    expect([one.popular.length, one.trakt]).toEqual([1, true]);
    expect(SearchListsResult.parse((await t.call({ op: 'search', query: 'lunch', language: 'en', kind: 'gift' })).body).lists).toHaveLength(1);
    expect(t.traktCalls()).toHaveLength(before);
    expect(t.calls.filter((c) => c.fn === 'find_public_lists').slice(1).map((c) => c.args.p_type)).toEqual(['recipe', 'recipe', 'gift']);
  });

  it('an app from before gets movie lists only, as it knows them', async () => {
    const t = setup({}, { find_public_lists: () => [cocon()], public_list: () => ({ ...recipes(), items: rows }), ...folders });
    const { body } = await t.call({ op: 'browse', month: 5, language: 'en' });
    expect(t.calls.find((c) => c.fn === 'find_public_lists')?.args.p_type).toBe('movie');
    expect(Object.keys((body as { popular: object[] }).popular[0] ?? {}).sort()).toEqual(['about', 'follows', 'likes', 'maker', 'name', 'posters', 'ref', 'source', 'titles', 'updated_at']);
    expect((await t.call({ op: 'preview', source: 'cocon', ref: COCON_ID, language: 'en', offset: 0 })).status).toBe(404);
  });

  it('a recipe list’s page: 50 rows at a time, photos as links that say nothing of whose they are (FR-006)', async () => {
    const t = setup({}, { public_list: () => ({ ...recipes(), items: rows }), ...folders });
    const { text, body } = await t.call({ op: 'preview', source: 'cocon', ref: COCON_ID, language: 'en', offset: 0, v: 2 });
    const page = SourceListPage.options[1].parse(body);
    expect([page.all.length, page.items.length, page.items[1]?.photo]).toEqual([60, 50, null]);
    expect(text).not.toContain(FAMILY);
    expect(text).not.toContain(FILE);
    t.files.set(`recipe-photos/${FAMILY}/${LEEK}/${FILE}`, 'the photo');
    const res = await t.open(page.items[0]?.photo ?? '');
    expect([res.status, res.headers.get('Content-Type'), await res.text()]).toEqual([200, 'image/jpeg', 'the photo']);
    expect(res.headers.get('Cache-Control')).toBe(`private, max-age=${PHOTO_SECONDS}`);
  });

  it('a photo’s link ends after an hour, can’t be changed or made up, and none is made once the list is private (SC-003)', async () => {
    const t = setup({}, { find_public_lists: () => [recipes()], ...folders });
    t.files.set(`recipe-photos/${FAMILY}/${LEEK}/${FILE}`, 'the photo');
    const link = BrowseResult.parse((await t.call({ op: 'browse', month: 5, language: 'en', kind: 'recipe' })).body).popular[0]?.photos[0] ?? '';
    expect((await t.open(link)).status).toBe(200);
    expect((await t.open(link, { now: () => NOW + PHOTO_SECONDS * 1000 })).status).toBe(404);
    expect((await t.open(link, { serviceKey: 'another' })).status).toBe(404);
    expect((await t.open(link, { serviceKey: '' })).status).toBe(404);
    const flipped = link.slice(0, -5) + (link.at(-5) === 'A' ? 'B' : 'A') + link.slice(-4);
    for (const bad of [flipped, `/functions/v1/list-sources?photo=${masked(LEEK)}`, '/functions/v1/list-sources?photo=AAAA', '/functions/v1/list-sources']) expect((await t.open(bad)).status).toBe(404);
    const gone = setup({}, { find_public_lists: () => [recipes()], public_photo_folders: () => [] });
    expect(BrowseResult.parse((await gone.call({ op: 'browse', month: 5, language: 'en', kind: 'recipe' })).body).popular[0]?.photos).toEqual([]);
  });

  const shared = { recipe: { photo_path: masked(LEEK), steps: [{ photo_path: masked(LEEK, STEP) }, { photo_path: `${COCON_ID}/${COCON_ID}/${STEP}` }], variants: [] }, list: { ref: COCON_ID, name: 'Weeknight dinners', maker: 'The Demange cocon' } };
  it('a recipe before saving it: its own photos only; one not public is not found', async () => {
    const t = setup({}, { public_recipe: () => shared, ...folders });
    const { body, text } = await t.call({ op: 'recipe', recipe_id: LEEK });
    expect(Object.keys((body as { signedPhotos: object }).signedPhotos)).toEqual([masked(LEEK), masked(LEEK, STEP)]);
    expect(text).not.toContain(FAMILY);
    expect((await setup().call({ op: 'recipe', recipe_id: LEEK })).status).toBe(404);
  });

  it('More recipes (spec 116): recipes with links for photos, recipe lists on the first page only', async () => {
    const leek = { id: LEEK, name: 'Leek gratin', total_minutes: 55, serves: 6, photo: masked(LEEK), maker: 'The Nguyen cocon' };
    const t = setup({}, { find_public_recipes: () => ({ allowed: true, total: 21, recipes: [leek, { ...leek, photo: null }] }), find_public_lists: () => [recipes()], ...folders });
    const { status, text, body } = await t.call({ op: 'recipes', query: ' Poireau  GRATIN ', offset: 0 });
    expect(status).toBe(200);
    const found = MoreRecipesResult.parse(body);
    expect(found).toMatchObject({ total: 21, recipes: [{ name: 'Leek gratin', maker: 'The Nguyen cocon' }, { photo: null }], lists: [{ name: 'Weeknight dinners' }] });
    expect(found.recipes[0]?.photo).toMatch(/^\/functions\/v1\/list-sources\?photo=/);
    expect(text).not.toContain(FAMILY);
    expect(t.calls).toContainEqual({ fn: 'find_public_recipes', args: { p_query: 'Poireau  GRATIN', p_offset: 0 } });
    expect(t.calls).toContainEqual({ fn: 'find_public_lists', args: { p_type: 'recipe', p_words: ['poireau', 'gratin'], p_limit: 20 } });
    t.calls.length = 0;
    expect((await t.call({ op: 'recipes', query: 'poireau', offset: 20 })).body).toMatchObject({ lists: [] });
    await t.call({ op: 'recipes', offset: 0 });
    expect(t.calls.filter((c) => c.fn === 'find_public_lists')).toEqual([{ fn: 'find_public_lists', args: { p_type: 'recipe', p_limit: 20 } }]);
    for (const bad of [{ query: '' }, { offset: 481 }, { query: 'x'.repeat(101) }]) expect((await t.call({ op: 'recipes', offset: 0, ...bad })).status).toBe(400);
  });

  it('More recipes: too many searches is a 429', async () => {
    const t = setup({}, { find_public_recipes: () => ({ allowed: false, total: 0, recipes: [] }) });
    expect(await t.call({ op: 'recipes', query: 'leek', offset: 0 })).toMatchObject({ status: 429, body: { status: 'too_many' } });
  });

  it('saves for the caller, then copies its photos; one that fails is tried again', async () => {
    const mine = `${LIST_ID}/${LEEK}`;
    const due = [{ bucket: 'recipe-photos', from_path: `${FAMILY}/${LEEK}/${FILE}`, to_path: `${mine}/${FILE}` }, { bucket: 'recipe-photos', from_path: `${FAMILY}/${LEEK}/${STEP}`, to_path: `${mine}/${STEP}` }, { bucket: 'recipe-photos', from_path: 'gone', to_path: 'nowhere' }];
    const t = setup({}, { save_public_recipe: () => LEEK, photo_copies_due: () => due });
    t.files.set(`recipe-photos/${FAMILY}/${LEEK}/${FILE}`, 'the photo');
    t.files.set(`recipe-photos/${FAMILY}/${LEEK}/${STEP}`, 'busy');
    expect((await t.call({ op: 'save_recipe', recipe_id: LEEK, language: 'fr' })).body).toEqual({ recipe_id: LEEK });
    expect(t.calls.find((c) => c.fn === 'save_public_recipe')?.args).toEqual({ p_user: 'user-1', p_recipe: LEEK, p_language: 'fr' });
    expect(t.files.get(`recipe-photos/${mine}/${FILE}`)).toBe('the photo');
    expect((t.calls.find((c) => c.fn === 'photos_copied')?.args.p_paths as string[]).sort()).toEqual([`${mine}/${FILE}`, 'nowhere'].sort());
    expect((await setup().call({ op: 'save_recipe', recipe_id: LEEK, language: 'fr' })).status).toBe(404);
  });

  it('photos of followed recipes, by the path the family’s rows have', async () => {
    const path = `${LIST_ID}/${LEEK}/${FILE}`;
    const t = setup({}, { followed_photos: () => [{ path, from_path: `${FAMILY}/${LEEK}/${FILE}`, pending: false }] });
    const { body, text } = await t.call({ op: 'photos', of: 'recipe', ids: [LEEK] });
    expect(Object.keys(FollowedPhotos.parse(body).photos)).toEqual([path]);
    expect(text).not.toContain(FAMILY);
    expect(t.calls).toEqual([{ fn: 'followed_photos', args: { p_user: 'user-1', p_bucket: 'recipe-photos', p_ids: [LEEK] } }]);
    expect((await t.call({ op: 'photos', of: 'recipe', ids: [LEEK] }, SERVICE)).status).toBe(401);
  });
});
