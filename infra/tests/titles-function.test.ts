import { describe, expect, it, vi } from 'vitest';
import { TitleDetails, TitlesRequest } from '../../packages/schemas/movies';
import { handle, readDetails, readSearch, TMDB_API, type Deps } from '../../supabase/functions/titles/handler';

// Spec 109 FR-002: the titles function (supabase/functions/titles), with a fake TMDB and database.
const KEY = 'tmdb-secret-key-123';
const TOKEN = 'eyJhbGciOiJIUzI1NiJ9.tmdb-read-access-token-which-is-long.sig';

const paddington = {
  id: 516729,
  title: 'Paddington in Peru',
  release_date: '2024-11-08',
  runtime: 106,
  genres: [{ id: 10751, name: 'Family' }, { id: 35, name: 'Comedy' }, { id: 12, name: 'Adventure' }],
  overview: 'Paddington and the Browns head to Peru.',
  poster_path: '/paddington.jpg',
  credits: {
    cast: [
      { name: 'Hugh Bonneville', order: 1 },
      { name: 'Ben Whishaw', order: 0 },
      { name: 'Emily Mortimer', order: 2 },
      { name: 'Olivia Colman', order: 3 },
      { name: 'Antonio Banderas', order: 4 },
    ],
    crew: [{ job: 'Producer', name: 'Rosie Alison' }, { job: 'Director', name: 'Dougal Wilson' }],
  },
  videos: { results: [{ site: 'Vimeo', type: 'Trailer', key: 'nope1234' }, { site: 'YouTube', type: 'Teaser', key: 'teaser12345' }, { site: 'YouTube', type: 'Trailer', key: 'NTvudSGfHRI', official: true }] },
};
const bear = { id: 136315, name: 'The Bear', first_air_date: '2022-06-23', number_of_seasons: 3, genres: [{ name: 'Drama' }], overview: '', poster_path: '/bear.jpg', created_by: [{ name: 'Christopher Storer' }], credits: { cast: [{ name: 'Jeremy Allen White', order: 0 }] }, videos: { results: [] } };

const answer = (body: unknown, status = 200) => () => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

type FakeDeps = Deps & { fetch: ReturnType<typeof vi.fn<(url: string, init: RequestInit) => Promise<Response>>>; allow: ReturnType<typeof vi.fn>; cache: Map<string, unknown> };

function deps(routes: Record<string, () => Response>, over: Partial<Deps> = {}): FakeDeps {
  const cache = new Map<string, unknown>();
  const d = {
    key: KEY,
    parse: (body: unknown) => {
      const r = TitlesRequest.safeParse(body);
      return r.success ? r.data : null;
    },
    checkDetails: (value: unknown) => {
      const r = TitleDetails.safeParse(value);
      return r.success ? r.data : null;
    },
    allow: vi.fn(async (jwt: string) => (jwt === 'member-jwt' ? true : null)),
    cacheGet: vi.fn(async (key: string) => cache.get(key) ?? null),
    cachePut: vi.fn(async (key: string, body: unknown) => void cache.set(key, body)),
    fetch: vi.fn(async (url: string, _init: RequestInit) => {
      const path = new URL(url).pathname.replace('/3', '');
      const route = routes[path];
      if (!route) throw new TypeError('connection refused');
      return route();
    }),
    ...over,
  };
  return Object.assign(d, { cache }) as FakeDeps;
}

const call = (body: unknown, token = 'member-jwt') =>
  new Request('http://kong:8000/functions/v1/titles', {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: JSON.stringify(body),
  });

describe('titles: details (FR-002, FR-006)', () => {
  it('picks what a title keeps: top 4 cast in order, the director, the official YouTube trailer', async () => {
    const d = deps({ '/movie/516729': answer(paddington) });
    const res = await handle(call({ op: 'details', tmdb_id: 516729, kind: 'movie', language: 'en' }), d);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      tmdb_id: 516729,
      kind: 'movie',
      title: 'Paddington in Peru',
      year: 2024,
      runtime_min: 106,
      seasons: null,
      genres: ['Family', 'Comedy', 'Adventure'],
      top_cast: ['Ben Whishaw', 'Hugh Bonneville', 'Emily Mortimer', 'Olivia Colman'],
      director: 'Dougal Wilson',
      overview: 'Paddington and the Browns head to Peru.',
      poster_path: '/paddington.jpg',
      trailer_youtube_key: 'NTvudSGfHRI',
    });
    const [url] = d.fetch.mock.calls[0] ?? [];
    expect(url).toContain(`${TMDB_API}/movie/516729?`);
    expect(url).toContain('append_to_response=credits%2Cvideos');
  });

  it('a series: its seasons and its creator; no trailer, none (SC-004)', () => {
    expect(readDetails(bear, 'series')).toMatchObject({ kind: 'series', seasons: 3, runtime_min: null, director: 'Christopher Storer', trailer_youtube_key: null, year: 2022 });
  });

  it("the family's language picks TMDB's, and a missing overview comes from English (FR-002)", async () => {
    const fetch = vi.fn(async (url: string) => {
      const lang = new URL(url).searchParams.get('language');
      return answer({ ...paddington, title: lang === 'fr-FR' ? 'Paddington au Pérou' : 'Paddington in Peru', overview: lang === 'fr-FR' ? '' : 'In English.' })();
    });
    const d = deps({}, { fetch });
    const res = await handle(call({ op: 'details', tmdb_id: 516729, kind: 'movie', language: 'fr' }), d);
    expect(await res.json()).toMatchObject({ title: 'Paddington au Pérou', overview: 'In English.' });
    expect(new URL(fetch.mock.calls[0]?.[0] ?? '').searchParams.get('language')).toBe('fr-FR');
  });

  it('caches details 7 days per title and language', async () => {
    const d = deps({ '/movie/516729': answer(paddington) });
    await handle(call({ op: 'details', tmdb_id: 516729, kind: 'movie', language: 'en' }), d);
    await handle(call({ op: 'details', tmdb_id: 516729, kind: 'movie', language: 'en' }), d);
    expect(d.fetch).toHaveBeenCalledTimes(1);
    expect([...d.cache.keys()]).toEqual(['movie:516729:en']);
  });

  it('never passes on a poster or trailer that isn\'t a TMDB path or a YouTube key', () => {
    const out = readDetails({ ...paddington, poster_path: 'https://evil.example/x.jpg', videos: { results: [{ site: 'YouTube', type: 'Trailer', key: 'javascript:alert(1)' }] } }, 'movie');
    expect(out).toMatchObject({ poster_path: null, trailer_youtube_key: null });
  });

  it('an unknown title is 404', async () => {
    const d = deps({ '/tv/1': answer({ status_message: 'not found' }, 404) });
    const res = await handle(call({ op: 'details', tmdb_id: 1, kind: 'series', language: 'en' }), d);
    expect(res.status).toBe(404);
  });
});

describe('titles: search (FR-005)', () => {
  it('titles and people, a person with their known titles', () => {
    const out = readSearch({
      results: [
        { media_type: 'movie', id: 1, title: 'Dune', release_date: '2021-09-15', poster_path: '/d.jpg' },
        { media_type: 'tv', id: 2, name: 'Dune: Prophecy', first_air_date: '2024-11-17', poster_path: null },
        { media_type: 'person', id: 3, name: 'Zendaya', known_for: [{ media_type: 'movie', id: 4, title: 'Challengers', release_date: '2024-04-18' }, { media_type: 'person', id: 5 }] },
        { media_type: 'collection', id: 6, name: 'Nope' },
      ],
    });
    expect(out.titles).toEqual([
      { tmdb_id: 1, kind: 'movie', title: 'Dune', year: 2021, poster_path: '/d.jpg' },
      { tmdb_id: 2, kind: 'series', title: 'Dune: Prophecy', year: 2024, poster_path: null },
    ]);
    expect(out.people).toEqual([{ tmdb_id: 3, name: 'Zendaya', known_for: [{ tmdb_id: 4, kind: 'movie', title: 'Challengers', year: 2024, poster_path: null }] }]);
  });

  it('searches /search/multi, adult titles off', async () => {
    const d = deps({ '/search/multi': answer({ results: [] }) });
    const res = await handle(call({ op: 'search', query: 'dune', language: 'es' }), d);
    expect(res.status).toBe(200);
    const url = new URL(d.fetch.mock.calls[0]?.[0] ?? '');
    expect(url.searchParams.get('query')).toBe('dune');
    expect(url.searchParams.get('language')).toBe('es-ES');
    expect(url.searchParams.get('include_adult')).toBe('false');
  });
});

describe('titles: the key never leaves the server (SC-001)', () => {
  it('a v3 key goes in the query to TMDB, and in no answer, error or not', async () => {
    const leak = answer({ status_message: `Invalid API key: ${KEY}` }, 401);
    for (const route of [answer({ results: [] }), leak, () => new Response('not json')]) {
      const d = deps({ '/search/multi': route });
      const res = await handle(call({ op: 'search', query: 'x', language: 'en' }), d);
      expect(await res.text()).not.toContain(KEY);
      expect(new URL(d.fetch.mock.calls[0]?.[0] ?? '').searchParams.get('api_key')).toBe(KEY);
    }
  });

  it('a read access token goes in the Authorization header, never the address', async () => {
    const d = deps({ '/search/multi': answer({ results: [] }) }, { key: TOKEN });
    await handle(call({ op: 'search', query: 'x', language: 'en' }), d);
    const [url, init] = d.fetch.mock.calls[0] ?? [];
    expect(url).not.toContain(TOKEN);
    expect((init?.headers as Record<string, string>).Authorization).toBe(`Bearer ${TOKEN}`);
  });

  it('TMDB down: 503, and the app says "Couldn\'t reach the film database"', async () => {
    const res = await handle(call({ op: 'search', query: 'x', language: 'en' }), deps({}));
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ status: 'unavailable' });
  });

  it('no key set: 503 without calling TMDB', async () => {
    const d = deps({ '/search/multi': answer({ results: [] }) }, { key: '' });
    expect((await handle(call({ op: 'search', query: 'x', language: 'en' }), d)).status).toBe(503);
    expect(d.fetch).not.toHaveBeenCalled();
  });

  it('the app holds no key', async () => {
    const { readFileSync, readdirSync, statSync } = await import('node:fs');
    const { join } = await import('node:path');
    const root = join(__dirname, '../../apps/app');
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        if (name === 'node_modules' || name.startsWith('.')) continue;
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else if (/\.(ts|tsx|js|json)$/.test(name) && /TMDB_API_KEY|api\.themoviedb\.org/.test(readFileSync(path, 'utf8'))) hits.push(path);
      }
    };
    walk(root);
    expect(hits).toEqual([]);
  });
});

describe('titles: who may call', () => {
  it('a member, within 300 calls an hour', async () => {
    expect((await handle(call({ op: 'search', query: 'x', language: 'en' }, ''), deps({}))).status).toBe(401);
    expect((await handle(call({ op: 'search', query: 'x', language: 'en' }, 'stranger'), deps({}))).status).toBe(401);
    const full = deps({}, { allow: vi.fn(async () => false) });
    expect((await handle(call({ op: 'search', query: 'x', language: 'en' }), full)).status).toBe(429);
    expect(full.fetch).not.toHaveBeenCalled();
  });

  it('a request it knows', async () => {
    const d = deps({});
    for (const body of [null, { op: 'search', query: '', language: 'en' }, { op: 'details', tmdb_id: -1, kind: 'movie', language: 'en' }, { op: 'person', tmdb_id: 1 }]) {
      expect((await handle(call(body), d)).status).toBe(400);
    }
    expect(d.allow).not.toHaveBeenCalled();
  });
});
