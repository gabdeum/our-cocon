// Specs 112 and 115: POST /functions/v1/list-sources, a member's token. Lists people made: other Cocon
// families' public lists of recipes, movies and wishes (the database decides what they show) and Trakt's
// movie lists, read with our client id, which never reaches the app (SC-001). The ops are ListSourcesRequest's
// (packages/schemas/list-sources.ts); the nightly job calls `sync_due` with the service key.
//   - Trakt's lists are kept 6 hours and a list's titles 24 (a sync wants them under 6). Only lists
//     with 25 likes or Trakt's own, 5 titles or more, and no blocked word (NC-15) are shown.
//   - Each title is matched by its TMDB id to the film database (titles/handler.ts); one without is skipped.
//   - What's followed or copied is written by the database's own functions, from what is read here:
//     the app never sends a title.
//   - Photos of other families' recipes and wishes (spec 115 FR-006, NC-27) come through this function:
//     GET ?photo=<link>, where the link is the photo's place and an hour's limit, encrypted, so it says
//     nothing of whose it is. A link is only made while the list is public, or for a family's own copy.
// Kept free of Deno and npm imports so the tests run it with fake dependencies; index.ts wires the real ones.
import { bearer, headers, json } from '../_shared/http.ts';
import { photoPaths, type Shared } from '../_shared/recipe-photos.ts';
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

/** How long a photo's link works. */
export const PHOTO_SECONDS = 60 * 60;
/** How many photos one call copies into a family's folder; the nightly job does the rest. */
export const PHOTO_COPIES = 48;
const COPIES_AT_ONCE = 8;

type Language = 'en' | 'fr' | 'es';
type ListKind = 'recipe' | 'movie' | 'gift';
type Bucket = 'recipe-photos' | 'gift-photos';
type Source = 'cocon' | 'trakt';
type TitleRef = { tmdb_id: number; kind: 'movie' | 'series' };
type TraktTitle = TitleRef & { title: string; year: number | null };

export type ListSourcesRequest =
  | { op: 'browse'; month: number; language: Language; kind?: 'all' | ListKind }
  | { op: 'search'; query: string; language: Language; kind?: 'all' | ListKind }
  | { op: 'preview'; source: Source; ref: string; language: Language; offset: number; v?: 2 }
  | { op: 'follow' | 'copy'; source: Source; ref: string; language: Language }
  | { op: 'sync' | 'publish'; list_id: string }
  | { op: 'recipe'; recipe_id: string }
  | { op: 'save_recipe'; recipe_id: string; language: Language }
  | { op: 'photos'; of: 'recipe' | 'gift'; ids: string[] }
  | { op: 'sync_due' };

export interface SourceList {
  type: ListKind;
  source: Source;
  ref: string;
  name: string;
  maker: string | null;
  about: string | null;
  count: number;
  likes: number | null;
  follows: number | null;
  updated_at: string | null;
  posters: string[];
  photos: string[];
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
  /** A stored photo's file; null when it isn't there. */
  photo: (bucket: string, path: string) => Promise<{ body: ReadableStream<Uint8Array>; type: string } | null>;
  /** Copies one: false when it isn't there any more. Copied already counts as done. Throws to try again later. */
  copyPhoto: (bucket: string, from: string, to: string) => Promise<boolean>;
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
    type: 'movie',
    source: 'trakt',
    ref: String(ref),
    name,
    maker: l.type === 'official' ? null : text(user.username ?? user.name, 80),
    about: text(l.description, 500),
    count: count(l.item_count),
    likes: count(l.likes ?? likes),
    follows: null,
    updated_at: updated,
    posters: [],
    photos: [],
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
  return cached(`list2:${ref}`, hours, deps, async () => {
    const list = readTraktList((await trakt(`/lists/${ref}`, deps)).body);
    if (!list) throw new NotFound();
    return list;
  });
}

/** FR-002: 25 likes or Trakt's own, and 5 titles. A list already followed stays, whatever its likes. */
const shows = (l: SourceList, deps: Deps) => l.count >= deps.rules.titlesMin && (l.maker === null || (l.likes ?? 0) >= deps.rules.likesMin);

/** Without lists that have a blocked word in their name, maker or line (NC-15). */
async function clean(lists: SourceList[], deps: Deps): Promise<SourceList[]> {
  if (lists.length === 0) return lists;
  const blocked = arr(await deps.asServer('blocked_texts', { p_texts: lists.map((l) => `${l.name} ${l.maker ?? ''} ${l.about ?? ''}`) }));
  return lists.filter((_, i) => blocked[i] === false);
}

/** Trakt's lists at `paths` (tried in turn until there are enough) that FR-002 lets us show, with their posters. */
function traktLists(key: string, paths: readonly string[], language: Language, deps: Deps): Promise<SourceList[]> {
  return cached(`lists2:${language}:${key}`, LISTS_HOURS, deps, async () => {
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

/** Other families' lists, as the database gives them: their photos become links. */
async function cocon(jwt: string, args: Record<string, unknown>, deps: Deps): Promise<SourceList[]> {
  return withPhotos(arr(await deps.asMember(jwt, 'find_public_lists', args)) as SourceList[], deps);
}

async function withPhotos(lists: SourceList[], deps: Deps): Promise<SourceList[]> {
  const [recipes, gifts] = await Promise.all(
    (['recipe', 'gift'] as const).map((kind) => publicPhotos(kind, lists.filter((l) => l.type === kind).flatMap((l) => l.photos), deps)),
  );
  return lists.map((l) => ({ ...l, photos: l.photos.flatMap((p) => (l.type === 'recipe' ? recipes : gifts)?.get(p) ?? []) }));
}

/** An app from before spec 115 asks for no kind: it knows movie lists only. */
const typeOf = (kind: 'all' | ListKind | undefined) => (kind === 'all' ? {} : { p_type: kind ?? 'movie' });
const wantsTrakt = (kind: 'all' | ListKind | undefined) => kind === undefined || kind === 'all' || kind === 'movie';
const none = { ok: true, lists: [] as SourceList[] };

/** A list as an app from before spec 115 reads it. */
function legacy({ type: _type, count: titles, photos: _photos, ...list }: SourceList) {
  return { ...list, titles };
}

async function browse(req: Extract<ListSourcesRequest, { op: 'browse' }>, jwt: string, deps: Deps) {
  const season = deps.rules.season(req.month);
  const type = typeOf(req.kind);
  const films = wantsTrakt(req.kind);
  const [ours, theirs, oursSeason, theirsSeason] = await Promise.all([
    cocon(jwt, { ...type, p_limit: LISTS_SHOWN }, deps),
    films ? orDown(traktLists('popular', [`/lists/trending?limit=40`, `/lists/popular?limit=40`], req.language, deps)) : none,
    season ? cocon(jwt, { ...type, p_terms: season.terms, p_limit: LISTS_SHOWN }, deps) : [],
    season && films ? orDown(traktLists(`season:${season.trakt}`, [searchPath(season.trakt)], req.language, deps)) : none,
  ]);
  const shape = (l: SourceList) => (req.kind ? l : legacy(l));
  return { season: mixed(oursSeason, theirsSeason.lists).map(shape), popular: mixed(ours, theirs.lists).map(shape), trakt: theirs.ok && theirsSeason.ok };
}

const searchPath = (query: string) => `/search/list?query=${encodeURIComponent(query)}&limit=40`;

async function search(req: Extract<ListSourcesRequest, { op: 'search' }>, jwt: string, deps: Deps) {
  const query = req.query.toLowerCase();
  const [ours, theirs] = await Promise.all([
    cocon(jwt, { ...typeOf(req.kind), p_words: query.split(/\s+/).slice(0, 10), p_limit: 20 }, deps),
    wantsTrakt(req.kind) ? orDown(traktLists(`search:${query}`, [searchPath(query)], req.language, deps)) : none,
  ]);
  return { lists: mixed(ours, theirs.lists).map((l) => (req.kind ? l : legacy(l))), trakt: theirs.ok };
}

async function preview(req: Extract<ListSourcesRequest, { op: 'preview' }>, jwt: string, deps: Deps) {
  const slice = <T>(xs: T[]) => xs.slice(req.offset, req.offset + deps.rules.page);
  const films = (list: SourceList, all: TitleRef[], items: Details[]) => {
    const page = { all: all.map((t) => ({ tmdb_id: t.tmdb_id, kind: t.kind })), items };
    return req.v ? { type: 'movie', list, ...page } : { list: legacy(list), ...page };
  };
  if (req.source === 'cocon') {
    const found = obj(await deps.asMember(jwt, 'public_list', { p_ref: req.ref }));
    if (!found.ref) throw new NotFound();
    const { items, ...raw } = found;
    const [list] = await withPhotos([raw as unknown as SourceList], deps);
    if (!list) throw new NotFound();
    if (list.type === 'movie') return films(list, arr(items) as Details[], slice(arr(items) as Details[]));
    // An app from before spec 115 has no page for these.
    if (!req.v) throw new NotFound();
    const all = arr(items) as { id: string; photo: string | null }[];
    const rows = slice(all);
    const links = await publicPhotos(list.type, rows.flatMap((r) => r.photo ?? []), deps);
    return { type: list.type, list, all: all.map((r) => r.id), items: rows.map((r) => ({ ...r, photo: links.get(r.photo ?? '') ?? null })) };
  }
  const [[list], all] = await Promise.all([traktList(req.ref, LISTS_HOURS, deps).then((l) => clean([l], deps)), traktItems(req.ref, ITEMS_HOURS, deps)]);
  if (!list || !shows(list, deps)) throw new NotFound();
  return films({ ...list, count: all.length }, all, await allDetails(slice(all), req.language, deps));
}

// --- Spec 115: other families' recipes, and photos ---------------------------------------------------------

/** FR-009: one before saving it, as a shared recipe reads (shared-recipe), with the list it's in. */
async function recipe(id: string, jwt: string, deps: Deps) {
  const found = obj(await deps.asMember(jwt, 'public_recipe', { p_recipe: id }));
  if (!found.recipe) throw new NotFound();
  const body = found.recipe as Shared['recipe'];
  const links = await publicPhotos('recipe', photoPaths({ photo_prefix: `${id}/${id}/`, recipe: body }), deps);
  return { recipe: body, signedPhotos: Object.fromEntries(links), list: found.list };
}

/** FR-011 Save to our recipes: the database writes it; its photos are copied right away. */
async function saveRecipe(req: Extract<ListSourcesRequest, { op: 'save_recipe' }>, user: string, deps: Deps) {
  const id = await deps.asServer('save_public_recipe', { p_user: user, p_recipe: req.recipe_id, p_language: req.language });
  if (typeof id !== 'string') throw new NotFound();
  await copyPhotos(user, deps);
  return { recipe_id: id };
}

const bucketOf = (kind: 'recipe' | 'gift'): Bucket => (kind === 'recipe' ? 'recipe-photos' : 'gift-photos');

/**
 * Links to photos of public recipes or wish lists, by the path others get (`<id>/<id>/<file>`): only of
 * those public right now (SC-003), wherever the path came from.
 */
async function publicPhotos(kind: 'recipe' | 'gift', masked: string[], deps: Deps): Promise<Map<string, string>> {
  const idOf = (path: string) => path.split('/')[1] ?? '';
  const out = new Map<string, string>();
  if (masked.length === 0) return out;
  const folders = arr(await deps.asServer('public_photo_folders', { p_ids: [...new Set(masked.map(idOf))] })) as { id: string; family_id: string }[];
  const familyOf = new Map(folders.map((f) => [f.id, f.family_id]));
  for (const path of new Set(masked)) {
    const [, id = '', file = ''] = path.split('/');
    const family = familyOf.get(id);
    if (family) out.set(path, await photoLink(bucketOf(kind), `${family}/${id}/${file}`, deps));
  }
  return out;
}

/** FR-006: the photos of the family's followed recipes or wish lists, by the path their rows have. */
async function followedPhotos(req: Extract<ListSourcesRequest, { op: 'photos' }>, user: string, deps: Deps) {
  const rows = arr(await deps.asServer('followed_photos', { p_user: user, p_bucket: bucketOf(req.of), p_ids: req.ids })) as { path: string; from_path: string; pending: boolean }[];
  const photos: Record<string, string> = {};
  for (const r of rows) photos[r.path] = await photoLink(bucketOf(req.of), r.from_path, deps);
  // Theirs by now (the list ended, or a copy was cut short): the files come over while they look.
  if (rows.some((r) => r.pending)) await copyPhotos(user, deps);
  return { photos };
}

/** Copies the photos waiting (a family's, or anyone's at night) into their own folders; how many are done. */
async function copyPhotos(user: string | null, deps: Deps): Promise<number> {
  try {
    const due = arr(await deps.asServer('photo_copies_due', { p_user: user, p_limit: PHOTO_COPIES })) as { to_path: string; bucket: string; from_path: string }[];
    const done: string[] = [];
    let next = 0;
    await Promise.all(
      Array.from({ length: Math.min(COPIES_AT_ONCE, due.length) }, async () => {
        while (next < due.length) {
          const c = due[next++]!;
          // One gone meanwhile isn't asked for again; one that failed is, the next time.
          await deps.copyPhoto(c.bucket, c.from_path, c.to_path).then(() => done.push(c.to_path), () => undefined);
        }
      }),
    );
    if (done.length > 0) await deps.asServer('photos_copied', { p_paths: done });
    return done.length;
  } catch {
    // Never in the way of what was saved: until they're copied, photos show from where they are.
    return 0;
  }
}

const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
function fromBase64url(text: string): Uint8Array<ArrayBuffer> | null {
  try {
    return Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

/** The links' own key, made from the service key: no other secret to set up, and never sent anywhere. */
async function photoKey(deps: Deps) {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(deps.serviceKey), 'HKDF', false, ['deriveKey']);
  const info = new TextEncoder().encode('cocon list-sources photo links');
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(), info }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

/** A link to one stored photo, for an hour. */
export async function photoLink(bucket: Bucket, path: string, deps: Deps): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const what = new TextEncoder().encode(JSON.stringify({ b: bucket, p: path, e: Math.floor(deps.now() / 1000) + PHOTO_SECONDS }));
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await photoKey(deps), what));
  const all = new Uint8Array(iv.length + sealed.length);
  all.set(iv);
  all.set(sealed, iv.length);
  return `/functions/v1/list-sources?photo=${base64url(all)}`;
}

/** GET ?photo=…: the photo itself, for a link made here less than an hour ago. */
async function showPhoto(token: string, deps: Deps): Promise<Response> {
  const gone = json(404, { status: 'not_found' });
  const all = /^[A-Za-z0-9_-]{40,600}$/.test(token) ? fromBase64url(token) : null;
  if (!all || !deps.serviceKey) return gone;
  let link: Raw;
  try {
    link = obj(JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.slice(0, 12) }, await photoKey(deps), all.slice(12)))));
  } catch {
    return gone;
  }
  const left = Number(link.e) - Math.floor(deps.now() / 1000);
  if (!(left > 0) || typeof link.b !== 'string' || typeof link.p !== 'string') return gone;
  const file = await deps.photo(link.b, link.p).catch(() => null);
  if (!file || !/^image\/(jpeg|webp)$/.test(file.type)) return gone;
  return new Response(file.body, {
    headers: { 'Content-Type': file.type, 'Cache-Control': `private, max-age=${left}`, 'Access-Control-Allow-Origin': '*', 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex' },
  });
}

/** Follow or copy (FR-006, FR-010): the database writes the list, from what is read here. */
async function save(req: Extract<ListSourcesRequest, { op: 'follow' | 'copy' }>, user: string, deps: Deps) {
  const args: Record<string, unknown> = { p_user: user, p_mode: req.op, p_source: req.source, p_ref: req.ref, p_language: req.language };
  if (req.source === 'trakt' && !shows(await traktList(req.ref, LISTS_HOURS, deps), deps)) throw new NotFound();
  if (req.source === 'trakt') Object.assign(args, await traktNow(req.ref, req.language, ITEMS_HOURS, deps));
  const id = await deps.asServer('save_source_list', args);
  if (typeof id !== 'string') throw new NotFound();
  if (req.op === 'copy' && req.source === 'cocon') await copyPhotos(user, deps);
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
  // Spec 115: the photos of what families saved or kept.
  const copied = await copyPhotos(null, deps);
  // Neither the film database being down nor one list's titles stops the syncs.
  await verify(null, deps).catch(() => undefined);
  const due = arr(await deps.asServer('trakt_follows_due', { p_limit: DUE_AT_ONCE + 1 })) as { ref: string; language: Language }[];
  let synced = 0;
  // The database stops before a call lasts too long, so any list synced means there may be more.
  let more = cocon > 0 || copied >= PHOTO_COPIES;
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
  if (request.method === 'GET') return showPhoto(new URL(request.url).searchParams.get('photo') ?? '', deps);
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
      case 'recipe':
        return json(200, await recipe(req.recipe_id, jwt, deps));
      case 'save_recipe':
        return json(200, await saveRecipe(req, caller.user, deps));
      case 'photos':
        return json(200, await followedPhotos(req, caller.user, deps));
    }
  } catch (error) {
    if (error instanceof NotFound) return json(404, { status: 'not_found' });
    if (error instanceof Unavailable) return json(503, { status: 'unavailable' });
    // The database's refusal of a read-only family (spec 095): the app opens the paywall on it.
    if (obj(error).hint === 'read_only') return json(403, { status: 'read_only', hint: 'read_only' });
    return json(500, { status: 'error' });
  }
}
