import { GiftDelivery, GiftGuestWrite, SharedGiftListResponse, SharedListEdit, SharedListResponse, SharedListWrite, SharedMovieListResponse, SharedRecipeListResponse, ShareToken, SharedTitleSearch, TitleSearchResult } from '@cocon/schemas';
import { readSharedRecipe, type SharedEndpoint, type SharedLoad } from './shared-recipe';

// Spec 106: the public page of a shared list (`/l/<token>`), signed out. It reads and ticks only
// through the `shared-list` endpoint, which checks the link on every call (FR-005).

export type SharedListLoad =
  | { kind: 'shared'; list: SharedListResponse }
  | { kind: 'gift'; list: SharedGiftListResponse }
  | { kind: 'movie'; list: SharedMovieListResponse }
  | { kind: 'recipe'; list: SharedRecipeListResponse }
  | { kind: 'not_shared' };

/** The page's query key. Not under `lists`, so a member's own sync never touches it. */
export const sharedListKey = (token: string) => ['shared-list', token] as const;

/** FR-006: the page refetches this often while it's open, in case a live message is missed. */
export const POLL_MS = 15_000;

/** Live pings within this long make one refetch (FR-006). */
export const PING_MS = 1000;

/** The public topic the database pings on each change (FR-006). */
export const sharedListTopic = (token: string) => `list-share:${token}`;

const endpoint = (supabaseUrl: string) => `${supabaseUrl.replace(/\/+$/, '')}/functions/v1/shared-list`;
const headers = (anonKey: string) => ({ apikey: anonKey, Authorization: `Bearer ${anonKey}` });

/** The endpoint's own "not shared", not a gateway's 404 for a function it doesn't have. */
async function notShared(res: Response): Promise<boolean> {
  const body: unknown = await res.json().catch(() => null);
  return (body as { status?: unknown } | null)?.status === 'not_shared';
}

const GUEST_KEY = 'cocon.shared-list.guest';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * FR-003: the random id this browser keeps, so a guest who opens the link twice counts once.
 * Never an IP or anything about them; null where there's no storage (the count then skips them).
 */
export function guestId(storage: Pick<Storage, 'getItem' | 'setItem'> | null = typeof localStorage === 'undefined' ? null : localStorage): string | null {
  try {
    const kept = storage?.getItem(GUEST_KEY);
    if (kept && UUID.test(kept)) return kept;
    if (!storage || typeof crypto === 'undefined' || !crypto.randomUUID) return null;
    const made = crypto.randomUUID();
    storage.setItem(GUEST_KEY, made);
    return made;
  } catch {
    return null;
  }
}

/**
 * A shared list from the endpoint. "Not shared" for a bad, stopped or ended link (all the same to
 * the viewer, SC-001); throws when the endpoint can't be reached, so the page offers to try again.
 */
export async function loadSharedList(token: string, guest: string | null, { supabaseUrl, anonKey, fetch: get = fetch }: SharedEndpoint, signal?: AbortSignal): Promise<SharedListLoad> {
  if (!ShareToken.safeParse(token).success) return { kind: 'not_shared' };
  const query = `?token=${encodeURIComponent(token)}${guest ? `&guest=${encodeURIComponent(guest)}` : ''}`;
  const res = await get(`${endpoint(supabaseUrl)}${query}`, { headers: headers(anonKey), ...(signal ? { signal } : {}) });
  if (res.status === 404 && (await notShared(res))) return { kind: 'not_shared' };
  if (!res.ok) throw new Error(`Share endpoint answered ${res.status}`);
  const body: unknown = await res.json();
  if ((body as { type?: unknown } | null)?.type === 'gift') {
    const gift = SharedGiftListResponse.safeParse(body);
    if (!gift.success) throw new Error('Unexpected shared gift list');
    // Photo links are relative to Supabase (the function only knows its internal address).
    const base = supabaseUrl.replace(/\/+$/, '');
    return { kind: 'gift', list: { ...gift.data, gifts: gift.data.gifts.map((g) => ({ ...g, photo: g.photo ? `${base}${g.photo}` : null })) } };
  }
  // Spec 109 FR-009: a movie list.
  if ((body as { type?: unknown } | null)?.type === 'movie') {
    const movie = SharedMovieListResponse.safeParse(body);
    if (!movie.success) throw new Error('Unexpected shared movie list');
    return { kind: 'movie', list: movie.data };
  }
  // Spec 114 FR-012: a recipe list.
  if ((body as { type?: unknown } | null)?.type === 'recipe') {
    const recipes = SharedRecipeListResponse.safeParse(body);
    if (!recipes.success) throw new Error('Unexpected shared recipe list');
    const base = supabaseUrl.replace(/\/+$/, '');
    return { kind: 'recipe', list: { ...recipes.data, recipes: recipes.data.recipes.map((r) => ({ ...r, photo: r.photo ? `${base}${r.photo}` : null })) } };
  }
  const parsed = SharedListResponse.safeParse(body);
  if (!parsed.success) throw new Error('Unexpected shared list');
  return { kind: 'shared', list: parsed.data };
}

/**
 * Spec 114 FR-012: one recipe of a shared recipe list. "Not shared" once the link has ended or the
 * recipe has left the list; throws when the endpoint can't be reached.
 */
export async function loadSharedListRecipe(token: string, recipe: string, { supabaseUrl, anonKey, fetch: get = fetch }: SharedEndpoint): Promise<SharedLoad> {
  if (!ShareToken.safeParse(token).success || !UUID.test(recipe)) return { kind: 'not_shared' };
  const res = await get(`${endpoint(supabaseUrl)}?token=${encodeURIComponent(token)}&recipe=${encodeURIComponent(recipe)}`, { headers: headers(anonKey) });
  if (res.status === 404 && (await notShared(res))) return { kind: 'not_shared' };
  if (!res.ok) throw new Error(`Share endpoint answered ${res.status}`);
  return readSharedRecipe(await res.json(), supabaseUrl);
}

/** How a tick went: done, the list moved on meanwhile, or why not (the page says each its own way). */
export type SharedTickResult = 'ok' | 'moved' | 'not_shared' | 'read_only' | 'too_many' | 'offline' | 'failed';

const unreached = () => (typeof navigator !== 'undefined' && navigator.onLine === false ? ('offline' as const) : ('failed' as const));

/** FR-007: one tick through the endpoint, which checks the link again. `guest`: whose changes the family can undo together (spec 117). */
export async function tickSharedList(token: string, guest: string | null, tick: Omit<SharedListWrite, 'op'>, { supabaseUrl, anonKey, fetch: post = fetch }: SharedEndpoint): Promise<SharedTickResult> {
  const write = SharedListWrite.safeParse({ op: 'tick', ...tick });
  if (!write.success) return 'failed';
  try {
    const res = await post(endpoint(supabaseUrl), {
      method: 'POST',
      headers: { ...headers(anonKey), 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, ...(guest ? { guest } : {}), ...write.data }),
    });
    if (res.ok) {
      const body: unknown = await res.json().catch(() => null);
      return (body as { status?: unknown } | null)?.status === 'moved' ? 'moved' : 'ok';
    }
    if (res.status === 404) return (await notShared(res)) ? 'not_shared' : 'failed';
    if (res.status === 403) return 'read_only';
    if (res.status === 429) return 'too_many';
    return 'failed';
  } catch {
    return unreached();
  }
}

// --- Spec 117: people with the link edit ----------------------------------------------------------

/** How a change went: done, the list moved on meanwhile (nothing was saved), or why not. */
export type SharedEditResult = 'ok' | 'moved' | 'not_shared' | 'read_only' | 'too_many' | 'too_long' | 'full' | 'gone' | 'offline' | 'failed';

const EDIT_REFUSALS: readonly SharedEditResult[] = ['not_shared', 'read_only', 'too_many', 'too_long', 'full', 'gone'];

/** FR-003, FR-004: one change through the endpoint, which checks the link and its access again. */
export async function editSharedList(token: string, guest: string | null, edit: SharedListEdit, { supabaseUrl, anonKey, fetch: post = fetch }: SharedEndpoint): Promise<SharedEditResult> {
  const checked = SharedListEdit.safeParse(edit);
  if (!guest || !checked.success) return 'failed';
  try {
    const res = await post(endpoint(supabaseUrl), {
      method: 'POST',
      headers: { ...headers(anonKey), 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, guest, ...checked.data }),
    });
    const status = ((await res.json().catch(() => null)) as { status?: unknown } | null)?.status;
    if (res.ok) return status === 'moved' ? 'moved' : 'ok';
    // The web server refuses a body that is too big itself.
    if (res.status === 413) return 'too_long';
    return EDIT_REFUSALS.find((r) => r === status) ?? 'failed';
  } catch {
    return unreached();
  }
}

/** Spec 120 FR-004: titles to add to a shared movie list, through the endpoint and never the film database itself. */
export async function searchSharedTitles(token: string, query: string, language: SharedTitleSearch['language'], { supabaseUrl, anonKey, fetch: post = fetch }: SharedEndpoint): Promise<{ ok: true; result: TitleSearchResult } | { ok: false; reason: 'unavailable' | 'too_many' }> {
  const checked = SharedTitleSearch.safeParse({ op: 'title_search', query, language });
  if (!checked.success) return { ok: false, reason: 'unavailable' };
  try {
    const res = await post(endpoint(supabaseUrl), {
      method: 'POST',
      headers: { ...headers(anonKey), 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, ...checked.data }),
    });
    if (res.status === 429) return { ok: false, reason: 'too_many' };
    const found = TitleSearchResult.safeParse(res.ok ? await res.json() : null);
    return found.success ? { ok: true, result: found.data } : { ok: false, reason: 'unavailable' };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}

// --- Spec 108: a guest's writes on a gift list ----------------------------------------------------

/** Why a guest's write didn't go through; each says what to do its own way. */
export type GiftWriteRefusal = 'taken' | 'gone' | 'not_shared' | 'read_only' | 'too_many' | 'too_much' | 'failed';

/** What a write gave back: a claim's state and delivery details, or a chip-in's id for the Tell step. */
export interface GiftWriteAnswer {
  status?: string;
  delivery: GiftDelivery | null;
  chipIn: string | null;
}

/** One write through the endpoint (FR-004–FR-008), which checks the link and the gift again. */
export async function giftGuestWrite(
  token: string,
  guest: string | null,
  write: GiftGuestWrite,
  { supabaseUrl, anonKey, fetch: post = fetch }: SharedEndpoint,
): Promise<{ ok: true; answer: GiftWriteAnswer } | { ok: false; reason: GiftWriteRefusal }> {
  const checked = GiftGuestWrite.safeParse(write);
  if (!guest || !checked.success) return { ok: false, reason: 'failed' };
  try {
    const res = await post(endpoint(supabaseUrl), {
      method: 'POST',
      headers: { ...headers(anonKey), 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, guest, ...checked.data }),
    });
    const body = (await res.json().catch(() => null)) as { status?: unknown; delivery?: unknown; chip_in?: unknown } | null;
    if (res.ok) {
      const delivery = GiftDelivery.safeParse(body?.delivery);
      return {
        ok: true,
        answer: {
          status: typeof body?.status === 'string' ? body.status : undefined,
          delivery: delivery.success ? delivery.data : null,
          chipIn: typeof body?.chip_in === 'string' ? body.chip_in : null,
        },
      };
    }
    const status = body?.status;
    const known: GiftWriteRefusal[] = ['taken', 'gone', 'not_shared', 'read_only', 'too_many', 'too_much'];
    return { ok: false, reason: known.includes(status as GiftWriteRefusal) ? (status as GiftWriteRefusal) : 'failed' };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}
