// Spec 112: POST /functions/v1/list-sources, a member's token. Movie lists people made: other Cocon
// families' public lists (the database decides what they show) and Trakt's, read with our client id,
// which never reaches the app (SC-001). The ops are ListSourcesRequest's
// (packages/schemas/list-sources.ts); the nightly job calls `sync_due` with the service key.
//   - Trakt's lists are kept 6 hours and a list's titles 24 (a sync wants them under 6). Only lists
//     with 25 likes or Trakt's own, 5 titles or more, and no blocked word (NC-15) are shown.
//   - Each title is matched by its TMDB id to the film database (titles/handler.ts); one without is skipped.
//   - What's followed or copied is written by the database's own functions, from what is read here:
//     the app never sends a title.
// Kept free of Deno and npm imports so the tests run it with fake dependencies; index.ts wires the real ones.
import { bearer, headers, json } from '../_shared/http.ts';
import { details as filmDetails, NotFound, Unavailable, whole, type Details, type FilmDeps } from '../titles/handler.ts';

export const TRAKT_API = 'https://api.trakt.tv';
export const TIMEOUT_MS = 8000;
export const LISTS_HOURS = 6;
export const ITEMS_HOURS = 24;
/** How many film details are asked for at once. */
const AT_ONCE = 12;
const TRAKT_PAGE = 100;
/** How many Trakt lists of a browse row or a search show. */
const LISTS_SHOWN = 10;
/** How many lists one `sync_due` call syncs; the nightly job calls until none are left. */
export const DUE_AT_ONCE = 8;
/** How many followers the database's syncs write at once: that many means there may be more. */
export const SYNC_PAGE = 100;

type Language = 'en' | 'fr' | 'es';
type Source = 'cocon' | 'trakt';
type TitleRef = { tmdb_id: number; kind: 'movie' | 'series' };
type TraktTitle = TitleRef & { title: string; year: number | null };

export type ListSourcesRequest =
  | { op: 'browse'; month: number; language: Language }
  | { op: 'search'; query: string; language: Language }
  | { op: 'preview'; source: Source; ref: string; language: Language; offset: number }
  | { op: 'follow' | 'copy'; source: Source; ref: string; language: Language }
  | { op: 'sync' | 'publish'; list_id: string }
  | { op: 'sync_due' };

export interface SourceList {
  source: Source;
  ref: string;
  name: string;
  maker: string | null;
  about: string | null;
  titles: number;
  likes: number | null;
  follows: number | null;
  updated_at: string | null;
  posters: string[];
}

export interface Rules {
  titlesMin: number;
  titlesMax: number;
  likesMin: number;
  page: number;
  syncAfterHours: number;
  /** The season of a month, with Trakt's search and the words of a Cocon list; null when it has none. */
  season: (month: number) => { trakt: string; terms: readonly string[] } | null;
}

export interface Deps {
  /** Trakt's client id; '' when it isn't set (Trakt then reads as unreachable). */
  traktClientId: string;
  serviceKey: string;
  film: FilmDeps;
  rules: Rules;
  parse: (body: unknown) => ListSourcesRequest | null;
  now: () => number;
  /** As the member (`list_sources_call`): who they are and whether they may call; null when the token isn't a member's. */
  allow: (jwt: string, op: string) => Promise<{ allowed: boolean; user: string } | null>;
  /** A database function as the member, or with the service role. Throws what the database refused. */
  asMember: (jwt: string, fn: string, args: Record<string, unknown>) => Promise<unknown>;
  asServer: (fn: string, args: Record<string, unknown>) => Promise<unknown>;
  cacheGet: (key: string, hours: number) => Promise<unknown>;
  cachePut: (key: string, body: unknown) => Promise<void>;
  fetch: (url: string, init: RequestInit) => Promise<Response>;
}

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Raw) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
function text(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null;
  // The database refuses control characters and half an emoji, which the cut can leave.
  const t = whole(v.replace(/[\s\p{Cc}]+/gu, ' ')).trim();
  if (t.length <= max) return t || null;
  return `${whole(t.slice(0, max - 1)).trim()}…`;
}
const count = (v: unknown): number => (Number.isInteger(v) && (v as number) > 0 ? (v as number) : 0);

async function inBatches<T, R>(xs: readonly T[], run: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(AT_ONCE, xs.length) }, async () => {
      while (next < xs.length) {
        const i = next++;
        out[i] = await run(xs[i] as T);
      }
    }),
  );
  return out;
}

// --- Trakt -------------------------------------------------------------------------------------------

async function trakt(path: string, deps: Deps): Promise<{ body: unknown; pages: number }> {
  if (!deps.traktClientId) throw new Unavailable();
  let res: Response;
  try {
    res = await deps.fetch(`${TRAKT_API}${path}`, {
      headers: { Accept: 'application/json', 'User-Agent': 'OurCocon/1.0', 'trakt-api-version': '2', 'trakt-api-key': deps.traktClientId },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: 'error',
    });
  } catch {
    throw new Unavailable();
  }
  if (res.status === 404) throw new NotFound();
  if (!res.ok) throw new Unavailable();
  try {
    return { body: await res.json(), pages: Number(res.headers.get('x-pagination-page-count')) || 1 };
  } catch {
    throw new Unavailable();
  }
}

/** One of Trakt's lists, as much of it as we show; null when it isn't a public list with an id. */
export function readTraktList(raw: unknown, likes?: unknown): SourceList | null {
  const l = obj(raw);
  const ref = obj(l.ids).trakt;
  const name = text(l.name, 80);
  if (!Number.isInteger(ref) || (ref as number) <= 0 || !name || (typeof l.privacy === 'string' && l.privacy !== 'public')) return null;
  const user = obj(l.user);
  const updated = typeof l.updated_at === 'string' && !Number.isNaN(Date.parse(l.updated_at)) ? new Date(l.updated_at).toISOString() : null;
  return {
    source: 'trakt',
    ref: String(ref),
    name,
    maker: l.type === 'official' ? null : text(user.username ?? user.name, 80),
    about: text(l.description, 500),
    titles: count(l.item_count),
    likes: count(l.likes ?? likes),
    follows: null,
    updated_at: updated,
    posters: [],
  };
}

function readTraktItems(raw: unknown): TraktTitle[] {
  const out: TraktTitle[] = [];
  const seen = new Set<string>();
  for (const item of arr(raw).map(obj)) {
    const kind = item.type === 'movie' ? 'movie' : item.type === 'show' ? 'series' : null;
    if (!kind) continue;
    const t = obj(item[item.type as string]);
    const id = obj(t.ids).tmdb;
    const title = text(t.title, 300);
    if (!Number.isInteger(id) || (id as number) <= 0 || (id as number) > 2_147_483_647 || !title || seen.has(`${kind}:${id}`)) continue;
    seen.add(`${kind}:${id}`);
    const year = Number.isInteger(t.year) && (t.year as number) >= 1870 && (t.year as number) <= 2100 ? (t.year as number) : null;
    out.push({ kind, tmdb_id: id as number, title, year });
  }
  return out;
}

async function cached<T>(key: string, hours: number, deps: Deps, read: () => Promise<T>): Promise<T> {
  const hit = await deps.cacheGet(key, hours).catch(() => null);
  if (hit !== null && hit !== undefined) return hit as T;
  const body = await read();
  await deps.cachePut(key, body).catch(() => undefined);
  return body;
}

/** A list's titles, the first 500 at most, in its order. */
function traktItems(ref: string, hours: number, deps: Deps): Promise<TraktTitle[]> {
  return cached(`items:${ref}`, hours, deps, async () => {
    const raw: unknown[] = [];
    for (let page = 1, pages = 1; page <= pages && raw.length < deps.rules.titlesMax; page++) {
      const got = await trakt(`/lists/${ref}/items/movie,show?page=${page}&limit=${TRAKT_PAGE}`, deps);
      // Anything but a list of titles isn't an empty list: a sync would take every title off.
      if (!Array.isArray(got.body)) throw new Unavailable();
      pages = got.pages;
      raw.push(...got.body);
    }
    return readTraktItems(raw).slice(0, deps.rules.titlesMax);
  });
}

function traktList(ref: string, hours: number, deps: Deps): Promise<SourceList> {
  return cached(`list:${ref}`, hours, deps, async () => {
    const list = readTraktList((await trakt(`/lists/${ref}`, deps)).body);
    if (!list) throw new NotFound();
    return list;
  });
}

/** FR-002: 25 likes or Trakt's own, and 5 titles. A list already followed stays, whatever its likes. */
const shows = (l: SourceList, deps: Deps) => l.titles >= deps.rules.titlesMin && (l.maker === null || (l.likes ?? 0) >= deps.rules.likesMin);

/** Without lists that have a blocked word in their name, maker or line (NC-15). */
async function clean(lists: SourceList[], deps: Deps): Promise<SourceList[]> {
  if (lists.length === 0) return lists;
  const blocked = arr(await deps.asServer('blocked_texts', { p_texts: lists.map((l) => `${l.name} ${l.maker ?? ''} ${l.about ?? ''}`) }));
  return lists.filter((_, i) => blocked[i] === false);
}

/** Trakt's lists at `paths` (tried in turn until there are enough) that FR-002 lets us show, with their posters. */
function traktLists(key: string, paths: readonly string[], language: Language, deps: Deps): Promise<SourceList[]> {
  return cached(`lists:${language}:${key}`, LISTS_HOURS, deps, async () => {
    const lists = new Map<string, SourceList>();
    for (const path of paths) {
      if (lists.size >= LISTS_SHOWN) break;
      const found = arr((await trakt(path, deps)).body)
        .map(obj)
        .map((x) => readTraktList(x.list, x.like_count))
        .filter((l): l is SourceList => l !== null && shows(l, deps));
      for (const l of await clean(found, deps)) if (!lists.has(l.ref)) lists.set(l.ref, l);
    }
    return inBatches([...lists.values()].slice(0, LISTS_SHOWN), async (list) => ({ ...list, posters: await posters(list.ref, language, deps) }));
  });
}

/** The first posters of a Trakt list; none rather than an error. */
async function posters(ref: string, language: Language, deps: Deps): Promise<string[]> {
  try {
    const first = readTraktItems((await trakt(`/lists/${ref}/items/movie,show?page=1&limit=5`, deps)).body).slice(0, 5);
    const found = await Promise.all(first.map((t) => filmDetails({ ...t, language }, deps.film).catch(() => null)));
    return found.map((d) => d?.poster_path ?? null).filter((p): p is string => p !== null);
  } catch {
    return [];
  }
}

/** Trakt's half of an answer: its lists, or `ok: false` when it can't be reached (FR-003's message). */
async function orDown(read: Promise<SourceList[]>): Promise<{ ok: boolean; lists: SourceList[] }> {
  try {
    return { ok: true, lists: await read };
  } catch (error) {
    if (error instanceof Unavailable || error instanceof NotFound) return { ok: false, lists: [] };
    throw error;
  }
}

/** One from each in turn, so neither source hides the other. */
function mixed(a: SourceList[], b: SourceList[]): SourceList[] {
  return Array.from({ length: Math.max(a.length, b.length) }, (_, i) => [a[i], b[i]]).flat().filter((x): x is SourceList => x !== undefined);
}

/**
 * The film database's details of these titles, in order; one it doesn't have (or an adult one) is
 * left out. Throws when it can't be reached: a sync must never take a title off for that.
 */
async function allDetails(titles: readonly TitleRef[], language: Language, deps: Deps): Promise<Details[]> {
  const found = await inBatches(titles, async (t) => {
    try {
      return await filmDetails({ tmdb_id: t.tmdb_id, kind: t.kind, language }, deps.film);
    } catch (error) {
      if (error instanceof NotFound) return null;
      throw error;
    }
  });
  return found.filter((d): d is Details => d !== null);
}

// --- Ops -------------------------------------------------------------------------------------------------

async function cocon(jwt: string, args: Record<string, unknown>, deps: Deps): Promise<SourceList[]> {
  return arr(await deps.asMember(jwt, 'find_public_lists', args)) as SourceList[];
}

async function browse(req: Extract<ListSourcesRequest, { op: 'browse' }>, jwt: string, deps: Deps) {
  const season = deps.rules.season(req.month);
  const [ours, theirs, oursSeason, theirsSeason] = await Promise.all([
    cocon(jwt, { p_limit: LISTS_SHOWN }, deps),
    orDown(traktLists('popular', [`/lists/trending?limit=40`, `/lists/popular?limit=40`], req.language, deps)),
    season ? cocon(jwt, { p_terms: season.terms, p_limit: LISTS_SHOWN }, deps) : [],
    season ? orDown(traktLists(`season:${season.trakt}`, [searchPath(season.trakt)], req.language, deps)) : { ok: true, lists: [] },
  ]);
  return { season: mixed(oursSeason, theirsSeason.lists), popular: mixed(ours, theirs.lists), trakt: theirs.ok && theirsSeason.ok };
}

const searchPath = (query: string) => `/search/list?query=${encodeURIComponent(query)}&limit=40`;

async function search(req: Extract<ListSourcesRequest, { op: 'search' }>, jwt: string, deps: Deps) {
  const query = req.query.toLowerCase();
  const [ours, theirs] = await Promise.all([
    cocon(jwt, { p_words: query.split(/\s+/).slice(0, 10), p_limit: 20 }, deps),
    orDown(traktLists(`search:${query}`, [searchPath(query)], req.language, deps)),
  ]);
  return { lists: mixed(ours, theirs.lists), trakt: theirs.ok };
}

async function preview(req: Extract<ListSourcesRequest, { op: 'preview' }>, jwt: string, deps: Deps) {
  const slice = <T>(xs: T[]) => xs.slice(req.offset, req.offset + deps.rules.page);
  if (req.source === 'cocon') {
    const found = obj(await deps.asMember(jwt, 'public_list', { p_ref: req.ref }));
    if (!found.ref) throw new NotFound();
    const { items, ...list } = found;
    const all = arr(items) as Details[];
    return { list, all: all.map((t) => ({ tmdb_id: t.tmdb_id, kind: t.kind })), items: slice(all) };
  }
  const [[list], all] = await Promise.all([traktList(req.ref, LISTS_HOURS, deps).then((l) => clean([l], deps)), traktItems(req.ref, ITEMS_HOURS, deps)]);
  if (!list || !shows(list, deps)) throw new NotFound();
  return { list: { ...list, titles: all.length }, all: all.map((t) => ({ tmdb_id: t.tmdb_id, kind: t.kind })), items: await allDetails(slice(all), req.language, deps) };
}

/** Follow or copy (FR-006, FR-010): the database writes the list, from what is read here. */
async function save(req: Extract<ListSourcesRequest, { op: 'follow' | 'copy' }>, user: string, deps: Deps) {
  const args: Record<string, unknown> = { p_user: user, p_mode: req.op, p_source: req.source, p_ref: req.ref, p_language: req.language };
  if (req.source === 'trakt' && !shows(await traktList(req.ref, LISTS_HOURS, deps), deps)) throw new NotFound();
  if (req.source === 'trakt') Object.assign(args, await traktNow(req.ref, req.language, ITEMS_HOURS, deps));
  const id = await deps.asServer('save_source_list', args);
  if (typeof id !== 'string') throw new NotFound();
  return { list_id: id };
}

/** A Trakt list with every title's details, as the database's functions take it. */
async function traktNow(ref: string, language: Language, hours: number, deps: Deps) {
  const [list] = await clean([await traktList(ref, Math.min(hours, LISTS_HOURS), deps)], deps);
  if (!list) throw new NotFound();
  // Only the list itself being gone ends its follows, so its titles not being found is Trakt failing.
  const items = await traktItems(ref, hours, deps).catch((error) => {
    throw error instanceof NotFound ? new Unavailable() : error;
  });
  return { p_name: list.name, p_maker: list.maker, p_titles: await allDetails(items, language, deps) };
}

/** NC-19: a list Trakt has no more ends for its followers; anything else unexpected leaves them alone. */
async function syncTrakt(ref: string, language: Language, deps: Deps): Promise<{ result: 'synced' | 'ended'; more: boolean }> {
  try {
    const n = await deps.asServer('sync_trakt_followers', { p_ref: ref, p_language: language, ...(await traktNow(ref, language, deps.rules.syncAfterHours, deps)) });
    return { result: 'synced', more: Number(n) >= SYNC_PAGE };
  } catch (error) {
    if (!(error instanceof NotFound)) throw error;
    await deps.asServer('end_trakt_follows', { p_ref: ref });
    return { result: 'ended', more: false };
  }
}

async function sync(listId: string, user: string, deps: Deps) {
  const list = obj(await deps.asServer('followed_list', { p_user: user, p_list: listId }));
  if (!list.source) throw new NotFound();
  const age = typeof list.synced_at === 'string' ? deps.now() - Date.parse(list.synced_at) : Infinity;
  // A read-only family's lists wait.
  if (list.writable !== true || age < deps.rules.syncAfterHours * 3_600_000) return { result: 'fresh' };
  if (list.source === 'cocon') {
    await deps.asServer('sync_cocon_follow', { p_list: listId });
    return { result: 'synced' };
  }
  return { result: (await syncTrakt(String(list.ref), list.language as Language, deps)).result };
}

/** Asks the film database for the details of a public list's titles that aren't its words yet. */
async function verify(listId: string | null, deps: Deps): Promise<void> {
  const byList = new Map<string, (TitleRef & { language: Language })[]>();
  for (const t of arr(await deps.asServer('unverified_titles', { p_list: listId, p_limit: deps.rules.titlesMax })) as (TitleRef & { list_id: string; language: Language })[])
    byList.set(t.list_id, [...(byList.get(t.list_id) ?? []), t]);
  for (const [id, titles] of byList) {
    const asked = titles.map((t) => ({ tmdb_id: t.tmdb_id, kind: t.kind }));
    await deps.asServer('verify_titles', { p_list: id, p_titles: await allDetails(titles, titles[0]!.language, deps), p_asked: asked });
  }
}

async function publish(listId: string, jwt: string, deps: Deps) {
  const mine = arr(await deps.asMember(jwt, 'public_list_followers', {})).map(obj);
  if (!mine.some((l) => l.list_id === listId)) throw new NotFound();
  await verify(listId, deps);
  return { status: 'ok' };
}

/** The nightly job (FR-006 "once a day otherwise"). `left`: call again; false once done or Trakt is down. */
async function syncDue(deps: Deps) {
  const cocon = Number(await deps.asServer('sync_cocon_follows', {})) || 0;
  // Neither the film database being down nor one list's titles stops the syncs.
  await verify(null, deps).catch(() => undefined);
  const due = arr(await deps.asServer('trakt_follows_due', { p_limit: DUE_AT_ONCE + 1 })) as { ref: string; language: Language }[];
  let synced = 0;
  let more = cocon >= SYNC_PAGE;
  let down = false;
  for (const f of due.slice(0, DUE_AT_ONCE)) {
    try {
      more = (await syncTrakt(f.ref, f.language, deps)).more || more;
      synced += 1;
    } catch (error) {
      await deps.asServer('trakt_sync_failed', { p_ref: f.ref, p_language: f.language });
      if (!(error instanceof Unavailable)) continue;
      down = true;
      break;
    }
  }
  return { cocon, trakt: synced, left: !down && (more || due.length > DUE_AT_ONCE) };
}

export async function handle(request: Request, deps: Deps): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (request.method !== 'POST') return json(405, { status: 'method_not_allowed' });
  const jwt = bearer(request);
  if (!jwt) return json(401, { status: 'unauthorized' });
  const req = deps.parse(await request.json().catch(() => null));
  if (!req) return json(400, { status: 'bad_request' });
  try {
    if (req.op === 'sync_due') {
      if (!deps.serviceKey || jwt !== deps.serviceKey) return json(401, { status: 'unauthorized' });
      return json(200, await syncDue(deps));
    }
    const caller = await deps.allow(jwt, req.op);
    if (!caller) return json(401, { status: 'unauthorized' });
    if (!caller.allowed) return json(429, { status: 'too_many' });
    switch (req.op) {
      case 'browse':
        return json(200, await browse(req, jwt, deps));
      case 'search':
        return json(200, await search(req, jwt, deps));
      case 'preview':
        return json(200, await preview(req, jwt, deps));
      case 'follow':
      case 'copy':
        return json(200, await save(req, caller.user, deps));
      case 'sync':
        return json(200, await sync(req.list_id, caller.user, deps));
      case 'publish':
        return json(200, await publish(req.list_id, jwt, deps));
    }
  } catch (error) {
    if (error instanceof NotFound) return json(404, { status: 'not_found' });
    if (error instanceof Unavailable) return json(503, { status: 'unavailable' });
    // The database's refusal of a read-only family (spec 095): the app opens the paywall on it.
    if (obj(error).hint === 'read_only') return json(403, { status: 'read_only', hint: 'read_only' });
    return json(500, { status: 'error' });
  }
}
