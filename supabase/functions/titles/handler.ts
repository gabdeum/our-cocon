// Spec 109 FR-002: POST /functions/v1/titles, a member's token. The film database (TMDB) through our
// server, so its key never reaches the app (SC-001):
//   {op: 'search', query, language}:          titles and people (a person with their known titles);
//   {op: 'details', tmdb_id, kind, language}: what a title keeps (packages/schemas/movies.ts › TitleDetails).
// Details are cached 7 days per title and language; the family's language picks TMDB's, and an
// overview missing in it comes from English. Each call counts towards the member's 300 an hour.
// Nothing TMDB answers is passed on as is: every field is picked, checked and cut to our limits.
// Kept free of Deno and npm imports so the tests run it with fake dependencies; index.ts wires the
// real ones (and the schemas, from _shared/movies.ts).
import { bearer, headers, json } from '../_shared/http.ts';

export const TMDB_API = 'https://api.themoviedb.org/3';
export const TIMEOUT_MS = 5000;
export const CACHE_DAYS = 7;

type Kind = 'movie' | 'series';
type Language = 'en' | 'fr' | 'es';
const TMDB_LANGUAGE: Record<Language, string> = { en: 'en-US', fr: 'fr-FR', es: 'es-ES' };

export type TitlesRequest =
  | { op: 'search'; query: string; language: Language }
  | { op: 'details'; tmdb_id: number; kind: Kind; language: Language };

export interface Details {
  tmdb_id: number;
  kind: Kind;
  title: string;
  year: number | null;
  runtime_min: number | null;
  seasons: number | null;
  genres: string[];
  top_cast: string[];
  director: string | null;
  overview: string;
  poster_path: string | null;
  trailer_youtube_key: string | null;
}

export interface Found {
  tmdb_id: number;
  kind: Kind;
  title: string;
  year: number | null;
  poster_path: string | null;
}

export interface Deps {
  /** TMDB's key: a v3 key, or a v4 read access token (longer); '' when it isn't set. */
  key: string;
  /** The request's body checked (TitlesRequest in packages/schemas/movies.ts), or null. */
  parse: (body: unknown) => TitlesRequest | null;
  /** Details checked (TitleDetails), or null: a cached answer, and ours before it goes out. */
  checkDetails: (value: unknown) => Details | null;
  /** As the member: whether they may make one more call this hour; null when the token isn't a member's. */
  allow: (jwt: string) => Promise<boolean | null>;
  /** A cached answer newer than `CACHE_DAYS`, or null. */
  cacheGet: (key: string) => Promise<unknown>;
  cachePut: (key: string, body: unknown) => Promise<void>;
  fetch: (url: string, init: RequestInit) => Promise<Response>;
}

// --- Picking TMDB's fields --------------------------------------------------------------------------

const POSTER = /^\/[A-Za-z0-9_-]{1,64}\.(jpg|png)$/;
const YOUTUBE = /^[A-Za-z0-9_-]{6,20}$/;

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Raw) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
/** Without half an emoji, which a cut can leave and the database refuses. */
export const whole = (t: string): string => t.replace(/\p{Surrogate}/gu, '');
function text(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null;
  const t = whole(v.replace(/[\s\p{Cc}]+/gu, ' ').trim().slice(0, max)).trim();
  return t || null;
}
const id = (v: unknown): number | null => (Number.isInteger(v) && (v as number) > 0 && (v as number) <= 2_147_483_647 ? (v as number) : null);
const year = (date: unknown): number | null => {
  const y = typeof date === 'string' ? Number(date.slice(0, 4)) : NaN;
  return Number.isInteger(y) && y >= 1870 && y <= 2100 ? y : null;
};
const between = (v: unknown, min: number, max: number): number | null => (Number.isInteger(v) && (v as number) >= min && (v as number) <= max ? (v as number) : null);
const poster = (v: unknown): string | null => (typeof v === 'string' && POSTER.test(v) ? v : null);

/** A search result's title: a movie or a TV show; anything else (a person's photo…) is dropped. */
function found(raw: unknown): Found | null {
  const r = obj(raw);
  const kind: Kind | null = r.media_type === 'movie' ? 'movie' : r.media_type === 'tv' ? 'series' : null;
  const tmdb = id(r.id);
  const title = text(kind === 'series' ? r.name : r.title, 300);
  if (!kind || !tmdb || !title) return null;
  return { tmdb_id: tmdb, kind, title, year: year(kind === 'series' ? r.first_air_date : r.release_date), poster_path: poster(r.poster_path) };
}

export function readSearch(raw: unknown): { titles: Found[]; people: { tmdb_id: number; name: string; known_for: Found[] }[] } {
  const results = arr(obj(raw).results);
  const titles = results.map(found).filter((x): x is Found => x !== null).slice(0, 20);
  const people = results
    .map((p) => {
      const r = obj(p);
      const tmdb = id(r.id);
      const name = text(r.name, 200);
      if (r.media_type !== 'person' || !tmdb || !name) return null;
      return { tmdb_id: tmdb, name, known_for: arr(r.known_for).map(found).filter((x): x is Found => x !== null).slice(0, 10) };
    })
    .filter((x) => x !== null)
    .slice(0, 5);
  return { titles, people };
}

/** The trailer: an official YouTube trailer first, then any YouTube trailer, then a teaser. */
function trailer(videos: unknown): string | null {
  const vs = arr(obj(videos).results).map(obj).filter((v) => v.site === 'YouTube' && typeof v.key === 'string' && YOUTUBE.test(v.key));
  const pick = vs.find((v) => v.type === 'Trailer' && v.official === true) ?? vs.find((v) => v.type === 'Trailer') ?? vs.find((v) => v.type === 'Teaser');
  return pick ? (pick.key as string) : null;
}

export function readDetails(raw: unknown, kind: Kind): Details | null {
  const r = obj(raw);
  const tmdb = id(r.id);
  const title = text(kind === 'series' ? r.name : r.title, 300);
  // Never an adult title: the search leaves them out, and a list to follow may hold one (spec 112).
  if (!tmdb || !title || r.adult === true) return null;
  const credits = obj(r.credits);
  const cast = arr(credits.cast)
    .map(obj)
    .sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0))
    .map((c) => text(c.name, 200))
    .filter((n): n is string => n !== null)
    .slice(0, 4);
  // A series' "director" is its creator (TMDB has no single director for a show).
  const director =
    kind === 'series'
      ? (arr(r.created_by).map((c) => text(obj(c).name, 200)).find((n) => n !== null) ?? null)
      : (arr(credits.crew).map(obj).filter((c) => c.job === 'Director').map((c) => text(c.name, 200)).find((n) => n !== null) ?? null);
  return {
    tmdb_id: tmdb,
    kind,
    title,
    year: year(kind === 'series' ? r.first_air_date : r.release_date),
    runtime_min: kind === 'movie' ? between(r.runtime, 1, 2000) : null,
    seasons: kind === 'series' ? between(r.number_of_seasons, 1, 500) : null,
    genres: [...new Set(arr(r.genres).map((g) => text(obj(g).name, 60)).filter((n): n is string => n !== null))].slice(0, 10),
    top_cast: cast,
    director,
    overview: text(r.overview, 4000) ?? '',
    poster_path: poster(r.poster_path),
    trailer_youtube_key: trailer(r.videos),
  };
}

// --- Calling TMDB ---------------------------------------------------------------------------------

export class Unavailable extends Error {}
export class NotFound extends Error {}

/** One TMDB call. The key goes in a header (v4 token) or the query (v3 key), never in an answer. */
async function tmdb(path: string, params: Record<string, string>, deps: FilmDeps): Promise<unknown> {
  const token = deps.key.length > 40;
  const query = new URLSearchParams({ ...params, ...(token ? {} : { api_key: deps.key }) });
  let res: Response;
  try {
    res = await deps.fetch(`${TMDB_API}${path}?${query}`, {
      headers: { Accept: 'application/json', ...(token ? { Authorization: `Bearer ${deps.key}` } : {}) },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: 'error',
    });
  } catch {
    throw new Unavailable();
  }
  if (res.status === 404) throw new NotFound();
  if (!res.ok) throw new Unavailable();
  try {
    return await res.json();
  } catch {
    throw new Unavailable();
  }
}

/** What the film database needs: `list-sources` (spec 112) and `shared-list` (spec 120) use it too. */
export type FilmDeps = Pick<Deps, 'key' | 'checkDetails' | 'cacheGet' | 'cachePut' | 'fetch'>;

export async function details(req: Omit<Extract<TitlesRequest, { op: 'details' }>, 'op'>, deps: FilmDeps): Promise<Details> {
  const cacheKey = `${req.kind}:${req.tmdb_id}:${req.language}`;
  const cached = deps.checkDetails(await deps.cacheGet(cacheKey).catch(() => null));
  if (cached && cached.tmdb_id === req.tmdb_id && cached.kind === req.kind) return cached;
  const path = `/${req.kind === 'series' ? 'tv' : 'movie'}/${req.tmdb_id}`;
  const lang = TMDB_LANGUAGE[req.language];
  const params = { language: lang, append_to_response: 'credits,videos', include_video_language: `${lang.slice(0, 2)},en,null` };
  const raw = obj(await tmdb(path, params, deps));
  // FR-002: an overview TMDB hasn't translated comes from English.
  if (req.language !== 'en' && !text(raw.overview, 4000)) {
    const en = obj(await tmdb(path, { language: TMDB_LANGUAGE.en }, deps).catch(() => null));
    if (text(en.overview, 4000)) raw.overview = en.overview;
  }
  const out = deps.checkDetails(readDetails(raw, req.kind));
  if (!out) throw new NotFound();
  // What's cached is what we answer, never TMDB's raw page.
  await deps.cachePut(cacheKey, out).catch(() => undefined);
  return out;
}

export async function search(req: Omit<Extract<TitlesRequest, { op: 'search' }>, 'op'>, deps: FilmDeps) {
  return readSearch(await tmdb('/search/multi', { query: req.query, language: TMDB_LANGUAGE[req.language], include_adult: 'false', page: '1' }, deps));
}

export async function handle(request: Request, deps: Deps): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (request.method !== 'POST') return json(405, { status: 'method_not_allowed' });
  const jwt = bearer(request);
  if (!jwt) return json(401, { status: 'unauthorized' });
  const req = deps.parse(await request.json().catch(() => null));
  if (!req) return json(400, { status: 'bad_request' });
  let allowed: boolean | null;
  try {
    allowed = await deps.allow(jwt);
  } catch {
    return json(500, { status: 'error' });
  }
  if (allowed === null) return json(401, { status: 'unauthorized' });
  if (!allowed) return json(429, { status: 'too_many' });
  if (!deps.key) return json(503, { status: 'unavailable' });
  try {
    if (req.op === 'search') return json(200, await search(req, deps));
    return json(200, await details(req, deps));
  } catch (error) {
    if (error instanceof NotFound) return json(404, { status: 'not_found' });
    return json(503, { status: 'unavailable' });
  }
}
