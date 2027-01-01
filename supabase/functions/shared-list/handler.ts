// Spec 106: the list share endpoint, the only public way to read or change a shared list (FR-005).
// Kept free of Deno and npm imports so the tests run it with fake dependencies; index.ts wires the
// real ones. The database checks the link on every call; this only checks shapes.

import type { Bucket } from '../_shared/photo-links.ts';
import { details, NotFound, search, type FilmDeps } from '../titles/handler.ts';
import { ownPhoto, photoPaths, type Shared } from '../_shared/recipe-photos.ts';

/** A share token: 32 random bytes in base64url (packages/schemas/share.ts). */
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
/** A UUID: the random id a guest's browser keeps (FR-003), a recipe's id (spec 114). */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** A list body's version: md5 in hex (SharedListResponse). */
const VERSION = /^[0-9a-f]{32}$/;
/** A list body is at most 20 000 characters, so never more lines (LIST_BODY_MAX). */
const MAX_LINE = 20000;

/** A database refusal the page tells apart: the migrations' `raise exception` names. */
export type Refusal = 'not_shared' | 'read_only' | 'too_many' | 'invalid' | 'taken' | 'gone' | 'too_much' | 'full';

/** Spec 108's server events, with no person and never a name, an amount or a gift. */
export type GiftEvent =
  | { event: 'gift_claimed'; properties: { case: 1 | 2 | 3 | 4 } }
  | { event: 'gift_claim_confirmed'; properties: Record<string, never> }
  | { event: 'gift_claim_released'; properties: { reason: 'guest' | 'expired' } }
  | { event: 'gift_chip_in_sent'; properties: { kind: 'fill' | 'link' | 'copy'; share: '25' | '50' | 'full' | 'other' } }
  | { event: 'gift_tell_sent'; properties: { has_message: boolean } };

type ChipInApp = 'paypal' | 'venmo' | 'revolut' | 'lydia' | 'mercado_pago' | 'other' | 'wero' | 'bizum' | 'zelle';
interface Way {
  id: string;
  app: ChipInApp;
  value: string;
}
/** A guest's write as `GiftGuestWrite` gives it back. */
type GiftWrite =
  | { op: 'claim' | 'confirm' | 'release' | 'chip_hold'; gift: string }
  | { op: 'chip_in'; gift: string; amount_cents: number; currency: string; app: ChipInApp; share: '25' | '50' | 'full' | 'other' }
  | { op: 'tell'; gift: string; chip_in: string | null; name: string; contact: string; tracking: string; message: string };

/**
 * packages/schemas/gifts.ts, the copy in `_shared` (index.ts passes it in; the tests the package
 * itself): one set of rules for the app, the page and this endpoint (L239).
 */
export interface GiftRules {
  giftListSettings: (raw: unknown) => { gift_mode: boolean; event_date?: string | null; layout: 'boxes' | 'list'; surprise: boolean; chip_in: boolean; ways: Way[]; delivery: Record<string, string | undefined> };
  chipInEffective: (s: { chip_in: boolean; ways: Way[] }) => boolean;
  shopUrl: (raw: string) => string | null;
  giftCase: (chipIn: boolean, hasShop: boolean) => 1 | 2 | 3 | 4;
  /** `GiftDelivery.safeParse`'s data, or null. */
  delivery: (raw: unknown) => Record<string, string | undefined> | null;
  /** `GiftGuestWrite.safeParse`'s data, or null. */
  write: (raw: unknown) => GiftWrite | null;
  kind: (app: ChipInApp) => 'fill' | 'link' | 'copy';
}

/** Spec 117: a guest's item, and a guest's change as `SharedListEdit` gives it back. */
interface GuestItem {
  name: string;
  price_cents: number | null;
  currency: string | null;
  shop_url: string | null;
  note: string;
  tags: string[];
}
type ListEdit =
  | { op: 'add_line'; line: string }
  | { op: 'save'; body: string; version: string }
  | { op: 'item_add'; item: GuestItem }
  | { op: 'item_edit'; gift: string; item: GuestItem }
  | { op: 'item_delete' | 'item_restore'; gift: string }
  // Spec 120: movie and recipe lists.
  | { op: 'title_add'; tmdb_id: number; kind: 'movie' | 'series'; language: 'en' | 'fr' | 'es' }
  | { op: 'title_delete' | 'title_restore'; title: string }
  | { op: 'recipe_remove' | 'recipe_restore'; recipe: string };

/** Spec 117's event, once per guest per hour, with no person and never what they wrote. */
export type EditEvent = { type: ListType; action: 'add' | 'edit' | 'delete' | 'text' };

/** packages/schemas/shared-edit.ts and lists.ts, the copies in `_shared`: the app's own rules (FR-006). */
export interface EditRules {
  /** `SharedListEdit.safeParse`'s data, or null. */
  edit: (raw: unknown) => ListEdit | null;
  /** `SharedTitleSearch.safeParse`'s data, or null. */
  search: (raw: unknown) => { query: string; language: 'en' | 'fr' | 'es' } | null;
  /** `appendToChecklist`: null when the text hasn't exactly one checklist. */
  append: (body: string, line: string) => string | null;
  bodyMax: number;
  /** The most bytes a request holds, and one that saves a text. */
  bytes: number;
  saveBytes: number;
}

/** The list types a link can be for (packages/schemas/lists.ts › ListType). */
const TYPES = ['classic', 'gift', 'movie', 'recipe'] as const;
type ListType = (typeof TYPES)[number];

export interface Deps {
  /** A service-role RPC: its result, or the refusal's name (any other failure throws). */
  rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown } | { refused: Refusal }>;
  /** `list_shared_opened`, a server event with no person (never content). */
  track: (event: 'list_shared_opened', properties: { type: ListType }) => Promise<void>;
  /** Spec 108's events (never stop a guest's write). */
  trackGift: (e: GiftEvent) => Promise<void>;
  /** Signed links to gift photos by path, relative (`/storage/v1/object/sign/…`); unsigned ones left out. */
  signPhotos: (paths: string[], seconds: number) => Promise<Record<string, string>>;
  /** The same for recipe photos (spec 114). */
  signRecipePhotos: (paths: string[], seconds: number) => Promise<Record<string, string>>;
  /** Links that don't show whose folder a photo is in, for a list that is or was public (spec 115, NC-28). */
  sealPhoto: (bucket: Bucket, path: string) => Promise<string>;
  gifts: GiftRules;
  edits: EditRules;
  /** Spec 120: the film database, for a title a guest adds. */
  film: FilmDeps;
  /** Spec 117's event (never stops a guest's write). */
  trackEdit: (properties: EditEvent) => Promise<void>;
}

/** Signed photo links last an hour, as shared recipes' do; the page refetches long before. */
export const SIGNED_SECONDS = 60 * 60;
/** A stored gift photo: `<family>/<list>/<uuid>.jpg` (the gifts table's own check). */
const PHOTO = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg$/;

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info, content-type',
  'Cache-Control': 'no-store',
  'X-Robots-Tag': 'noindex',
};

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...headers, 'Content-Type': 'application/json' } });
const refusedStatus: Record<Refusal, number> = { not_shared: 404, read_only: 403, too_many: 429, invalid: 400, taken: 409, gone: 410, too_much: 409, full: 409 };

/** FR-003: a guest's first open counts once; the event never stops the page from loading. */
async function opened(token: string, guest: string, deps: Deps) {
  try {
    const result = await deps.rpc('shared_list_opened', { p_token: token, p_guest: guest });
    if ('refused' in result) return;
    const answer = result.data as { type?: unknown; first?: unknown } | null;
    if (answer?.first === true && TYPES.includes(answer.type as ListType)) await deps.track('list_shared_opened', { type: answer.type as ListType });
  } catch {
    // Counting is a nicety: the list still opens.
  }
}

export async function handle(request: Request, deps: Deps): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  try {
    if (request.method === 'GET') {
      const params = new URL(request.url).searchParams;
      const token = params.get('token') ?? '';
      if (!TOKEN.test(token)) return json(404, { status: 'not_shared' });
      // Spec 114 FR-012: one recipe of a recipe list; the database checks it's still in it.
      const recipe = params.get('recipe');
      if (recipe !== null) return await recipePage(token, recipe, deps);
      const guest = params.get('guest') ?? '';
      const result = await deps.rpc('shared_list', { p_token: token, ...(UUID.test(guest) ? { p_guest: guest } : {}) });
      if ('refused' in result) return json(refusedStatus[result.refused], { status: result.refused });
      if (!result.data) return json(404, { status: 'not_shared' });
      if (UUID.test(guest)) await opened(token, guest, deps);
      const raw = result.data as { type?: unknown };
      if (raw.type === 'gift') return json(200, await giftPage(raw as RawGiftList, deps));
      if (raw.type === 'recipe') return json(200, await recipeListPage(raw as RawRecipeList, deps));
      return json(200, result.data);
    }
    if (request.method !== 'POST') return json(405, { status: 'method_not_allowed' });
    // Only a saved text may be longer than 4 KB (spec 117 FR-006). The web server refuses more before this.
    const text = await request.text();
    const size = new TextEncoder().encode(text).length;
    if (size > deps.edits.saveBytes) return json(413, { status: 'too_long' });
    const body = parseJson(text);
    if (!body || typeof body !== 'object') return json(400, { status: 'bad_request' });
    const { token, op, line, checked, version, guest } = body as Record<string, unknown>;
    if (size > deps.edits.bytes && op !== 'save') return json(413, { status: 'too_long' });
    if (typeof token !== 'string' || !TOKEN.test(token)) return json(404, { status: 'not_shared' });
    if (typeof op === 'string' && EDITS.includes(op)) return await listEdit(token, body as Record<string, unknown>, deps);
    if (op === 'title_search') return await titleSearch(token, body as Record<string, unknown>, deps);
    if (op !== 'tick') return await giftWrite(token, body as Record<string, unknown>, deps);
    if (!Number.isInteger(line) || (line as number) < 0 || (line as number) > MAX_LINE || typeof checked !== 'boolean' || typeof version !== 'string' || !VERSION.test(version)) {
      return json(400, { status: 'bad_request' });
    }
    const result = await deps.rpc('shared_list_tick', { p_token: token, p_line: line, p_checked: checked, p_version: version, ...(typeof guest === 'string' && UUID.test(guest) ? { p_guest: guest } : {}) });
    if ('refused' in result) return json(refusedStatus[result.refused], { status: result.refused });
    // 'ok', or 'moved' (the body changed since: the page refetches) or 'invalid' (not a checkbox).
    if (result.data === 'invalid') return json(400, { status: 'invalid' });
    return json(200, { status: result.data === 'moved' ? 'moved' : 'ok' });
  } catch {
    return json(500, { status: 'error' });
  }
}

const parseJson = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

// --- Spec 117: people with the link edit ---------------------------------------------------------------

const EDITS: readonly string[] = ['add_line', 'save', 'item_add', 'item_edit', 'item_delete', 'item_restore', 'title_add', 'title_delete', 'title_restore', 'recipe_remove', 'recipe_restore'] satisfies ListEdit['op'][];
/** An added line lands on the text as it is now; someone saving at the same moment is tried again. */
const ADD_TRIES = 3;

/** FR-003, FR-004: one change. The database checks the link and that it's for editing, in the write itself. */
async function listEdit(token: string, body: Record<string, unknown>, deps: Deps): Promise<Response> {
  const { guest, ...rest } = body;
  delete rest.token;
  if (typeof guest !== 'string' || !UUID.test(guest)) return json(400, { status: 'bad_request' });
  const edit = deps.edits.edit(rest);
  if (!edit) return json(400, { status: 'bad_request' });
  const base = { p_token: token, p_guest: guest };

  if (edit.op === 'save') return edited(await deps.rpc('shared_list_save', { ...base, p_body: edit.body, p_version: edit.version, p_added: false }), { type: 'classic', action: 'text' }, deps);
  if (edit.op === 'add_line') {
    for (let i = 1; ; i++) {
      const read = await deps.rpc('shared_list', { p_token: token });
      if ('refused' in read) return refused(read);
      const list = read.data as { type?: unknown; access?: unknown; body?: unknown; version?: unknown } | null;
      if (!list) return json(404, { status: 'not_shared' });
      if (list.type !== 'classic' || list.access !== 'edit' || typeof list.body !== 'string') return json(403, { status: 'read_only' });
      const next = deps.edits.append(list.body, edit.line);
      if (next === null) return json(200, { status: 'moved' });
      if (next.length > deps.edits.bodyMax) return json(413, { status: 'too_long' });
      const result = await deps.rpc('shared_list_save', { ...base, p_body: next, p_version: list.version, p_added: true });
      const moved = !('refused' in result) && (result.data as { status?: unknown }).status === 'moved';
      if (!moved || i === ADD_TRIES) return edited(result, { type: 'classic', action: 'add' }, deps);
    }
  }
  if (edit.op === 'item_add' || edit.op === 'item_edit') {
    // A link that doesn't check out is refused; the shop's name is its address, never what a guest says it is.
    const url = edit.item.shop_url === null ? null : deps.gifts.shopUrl(edit.item.shop_url);
    if (edit.item.shop_url !== null && url === null) return json(400, { status: 'bad_request' });
    const item = { ...edit.item, shop_url: url, shop_name: url === null ? null : new URL(url).hostname.replace(/^www\./, '').slice(0, 80) };
    const args = edit.op === 'item_add' ? { p_op: 'add' } : { p_op: 'edit', p_gift: edit.gift };
    return edited(await deps.rpc('shared_list_item', { ...base, ...args, p_item: item }), { type: 'gift', action: edit.op === 'item_add' ? 'add' : 'edit' }, deps);
  }
  if (edit.op === 'title_add') {
    const title = await filmCall(token, deps, () => details({ tmdb_id: edit.tmdb_id, kind: edit.kind, language: edit.language }, deps.film));
    if (title instanceof Response) return title;
    return edited(await deps.rpc('shared_list_title', { ...base, p_op: 'add', p_details: title }), { type: 'movie', action: 'add' }, deps);
  }
  if ('title' in edit) {
    return edited(await deps.rpc('shared_list_title', { ...base, p_op: edit.op === 'title_delete' ? 'delete' : 'restore', p_title: edit.title }), { type: 'movie', action: 'delete' }, deps);
  }
  if ('recipe' in edit) {
    return edited(await deps.rpc('shared_list_recipe_out', { ...base, p_recipe: edit.recipe, p_restore: edit.op === 'recipe_restore' }), { type: 'recipe', action: 'delete' }, deps);
  }
  return edited(await deps.rpc('shared_list_item', { ...base, p_op: edit.op === 'item_delete' ? 'delete' : 'restore', p_gift: edit.gift }), { type: 'gift', action: 'delete' }, deps);
}

/** Spec 120 FR-004: titles to add. The database counts each call, so a link can't be used to search at will. */
async function titleSearch(token: string, body: Record<string, unknown>, deps: Deps): Promise<Response> {
  const { token: _token, guest: _guest, ...rest } = body;
  const query = deps.edits.search(rest);
  if (!query) return json(400, { status: 'bad_request' });
  const found = await filmCall(token, deps, () => search(query, deps.film));
  return found instanceof Response ? found : json(200, found);
}

/** One call to the film database, for a movie list whose link lets people edit. */
async function filmCall<T>(token: string, deps: Deps, call: () => Promise<T>): Promise<T | Response> {
  const allowed = await deps.rpc('shared_titles_call', { p_token: token });
  if ('refused' in allowed) return refused(allowed);
  if (allowed.data !== true) return refused({ refused: 'too_many' });
  if (!deps.film.key) return json(503, { status: 'unavailable' });
  try {
    return await call();
  } catch (error) {
    return error instanceof NotFound ? refused({ refused: 'gone' }) : json(503, { status: 'unavailable' });
  }
}

/** What the database answered, and the event when this change is the guest's first in an hour. */
async function edited(result: { data: unknown } | { refused: Refusal }, event: EditEvent, deps: Deps): Promise<Response> {
  if ('refused' in result) return refused(result);
  const answer = result.data as { status: string; first?: boolean; gift?: string };
  // Answered rather than raised, so the try still counts towards the hour's limit.
  if (answer.status === 'gone' || answer.status === 'full') return refused({ refused: answer.status });
  if (answer.first === true) await deps.trackEdit(event).catch(() => undefined);
  return json(200, { status: answer.status === 'moved' ? 'moved' : 'ok', ...(answer.gift ? { gift: answer.gift } : {}) });
}

// --- Spec 114: recipe lists --------------------------------------------------------------------------

/** What `shared_list` gives for a recipe list; `photo_prefix` is the family's folder. */
interface RawRecipeList {
  type: 'recipe';
  /** The list is or was public with this link: its page says nothing of whose it is (spec 115). */
  public?: boolean;
  name: string;
  shared_by: string[];
  access: 'look' | 'edit';
  duration: string;
  expires_at: string | null;
  photo_prefix: string;
  recipes: {
    id: string;
    name: string;
    total_minutes: number | null;
    serves: number;
    photo_path: string | null;
    variant_count: number;
    /** Spec 120: another cocon's recipe: whose, and its photo in that cocon's folder. */
    from?: string;
    photo_from?: string | null;
  }[];
}

/** FR-012: the list's rows, with a signed link to each photo and never its path. */
async function recipeListPage(list: RawRecipeList, deps: Deps) {
  const own = (r: RawRecipeList['recipes'][number]) => (ownPhoto(r.photo_path, `${list.photo_prefix}${r.id}/`) ? r.photo_path : null);
  const paths = list.recipes.flatMap((r) => own(r) ?? []);
  const signed = await photoLinks('recipe-photos', paths, list.public === true, deps).catch(() => ({}) as Record<string, string>);
  // Another cocon's photo is in its own folder, which this link doesn't show.
  const lent = Object.fromEntries(
    await Promise.all(list.recipes.flatMap((r) => (r.photo_from && PHOTO_FROM.test(r.photo_from) ? [deps.sealPhoto('recipe-photos', r.photo_from).then((url) => [r.id, url] as const)] : []))),
  ) as Record<string, string>;
  return {
    type: 'recipe',
    name: list.name,
    shared_by: list.shared_by,
    can_edit: false,
    access: list.access,
    duration: list.duration,
    expires_at: list.expires_at,
    recipes: list.recipes.map((r) => ({
      id: r.id,
      name: r.name,
      total_minutes: r.total_minutes,
      serves: r.serves,
      variant_count: r.variant_count,
      from: r.from ?? null,
      photo: r.from ? (lent[r.id] ?? null) : (signed[own(r) ?? ''] ?? null),
    })),
  };
}

/** A photo as the database says where it is for another cocon's recipe: `<cocon>/<recipe>/<photo>`. */
const PHOTO_FROM = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|webp)$/;

/** One recipe, exactly as its own link would give it (`shared-recipe`), or "not shared" (SC-004). */
async function recipePage(token: string, recipe: string, deps: Deps): Promise<Response> {
  if (!UUID.test(recipe)) return json(404, { status: 'not_shared' });
  const result = await deps.rpc('shared_list_recipe', { p_token: token, p_recipe: recipe });
  if ('refused' in result) return refused(result);
  const shared = result.data as (Shared & { public?: boolean; photo_from?: string | null }) | null;
  if (!shared) return json(404, { status: 'not_shared' });
  const paths = photoPaths(shared);
  const from = shared.photo_from;
  const links = from
    ? Object.fromEntries(
        await Promise.all(paths.map((p) => [p, `${from}${p.split('/')[2]}`] as const).filter(([, real]) => PHOTO_FROM.test(real)).map(async ([p, real]) => [p, await deps.sealPhoto('recipe-photos', real)] as const)),
      )
    : await photoLinks('recipe-photos', paths, shared.public === true, deps);
  const page = { recipe: shared.recipe, signedPhotos: links };
  if (shared.public !== true) return json(200, page);
  // The family's folder reads as the recipe's own id, as other families get it (`_masked_photo`).
  const family = shared.photo_prefix.split('/')[0] ?? '';
  return json(200, UUID.test(family) ? JSON.parse(JSON.stringify(page).replaceAll(family, recipe)) : { ...page, signedPhotos: {} });
}

/** A link to each photo, by its path: signed by Storage, or one that shows no path for a public list. */
async function photoLinks(bucket: Bucket, paths: string[], isPublic: boolean, deps: Deps): Promise<Record<string, string>> {
  if (paths.length === 0) return {};
  if (isPublic) return Object.fromEntries(await Promise.all(paths.map(async (p) => [p, await deps.sealPhoto(bucket, p)] as const)));
  return bucket === 'recipe-photos' ? deps.signRecipePhotos(paths, SIGNED_SECONDS) : deps.signPhotos(paths, SIGNED_SECONDS);
}

// --- Spec 108: gift lists ----------------------------------------------------------------------------

/** What `shared_list` gives for a gift list (the migration's), before this endpoint checks it. */
interface RawGiftList {
  type: 'gift';
  /** As a recipe list's. */
  public?: boolean;
  name: string;
  shared_by: string[];
  can_edit: boolean;
  access: 'look' | 'tick' | 'edit';
  duration: string;
  expires_at: string | null;
  settings: unknown;
  delivery: unknown;
  photo_prefix: string;
  expired: number;
  /** The family closed the list (`settings.closed_at`): guests only look. */
  closed?: boolean;
  gifts: {
    id: string;
    name: string;
    price_cents: number | null;
    currency: string | null;
    shop_url: string | null;
    shop_name: string | null;
    photo_path: string | null;
    note: string;
    most_wanted: boolean;
    tags?: string[];
    chip_in: boolean;
    taken: boolean;
    held?: boolean;
    taken_by: string | null;
    mine: 'held' | 'ordered' | 'chipping' | null;
    raised_cents: number;
    chip_in_count: number;
  }[];
}

/** Each gift's case and shop link, from the settings as the app reads them (FR-003, L239). */
function giftCases(list: RawGiftList, rules: GiftRules) {
  const settings = rules.giftListSettings(list.settings);
  const chipIn = rules.chipInEffective(settings);
  return {
    settings,
    gifts: list.gifts.map((g) => {
      const shop = g.shop_url ? rules.shopUrl(g.shop_url) : null;
      return { ...g, shop_url: shop, case: rules.giftCase(chipIn && g.chip_in, shop !== null) };
    }),
  };
}

/** FR-002: the page's gift list. Only ways and links that check out reach a guest; never an id but gifts'. */
async function giftPage(list: RawGiftList, deps: Deps) {
  const { settings, gifts } = giftCases(list, deps.gifts);
  for (let i = 0; i < Math.min(list.expired ?? 0, 50); i++) await safeTrack(deps, { event: 'gift_claim_released', properties: { reason: 'expired' } });
  const paths = gifts.flatMap((g) => (g.photo_path && PHOTO.test(g.photo_path) && g.photo_path.startsWith(list.photo_prefix) ? [g.photo_path] : []));
  const signed = await photoLinks('gift-photos', paths, list.public === true, deps).catch(() => ({}) as Record<string, string>);
  return {
    type: 'gift',
    name: list.name,
    shared_by: list.shared_by,
    can_edit: list.can_edit,
    access: list.access,
    duration: list.duration,
    expires_at: list.expires_at,
    event_date: settings.event_date ?? null,
    layout: settings.layout,
    surprise: settings.surprise,
    // Spec 113: off, the database already gives no ways, claims or right to change anything.
    gift_mode: settings.gift_mode,
    closed: list.closed === true,
    ways: deps.gifts.chipInEffective(settings) ? settings.ways : [],
    // Only for a guest buying a gift whose shop link checks out (FR-004), as the claim's answer does.
    delivery: list.delivery && gifts.some((g) => (g.mine === 'held' || g.mine === 'ordered') && g.shop_url !== null) ? deps.gifts.delivery(list.delivery) : null,
    gifts: gifts.map((g) => ({
      id: g.id,
      name: g.name,
      price_cents: g.price_cents,
      currency: g.currency,
      shop_url: g.shop_url,
      shop_name: g.shop_name,
      photo: (g.photo_path && signed[g.photo_path]) || null,
      note: g.note,
      most_wanted: g.most_wanted,
      tags: g.tags ?? [],
      case: g.case,
      taken: g.taken,
      held: g.held === true,
      taken_by: g.taken_by,
      mine: g.mine,
      raised_cents: g.raised_cents,
      chip_in_count: g.chip_in_count,
    })),
  };
}

async function safeTrack(deps: Deps, e: GiftEvent) {
  try {
    await deps.trackGift(e);
  } catch {
    // Analytics never stop a guest.
  }
}

const refused = (r: { refused: Refusal }) => json(refusedStatus[r.refused], { status: r.refused });

/** FR-004–FR-006, FR-008: a guest's write on a gift. The database checks the link and the rules again. */
async function giftWrite(token: string, body: Record<string, unknown>, deps: Deps): Promise<Response> {
  const { guest, ...rest } = body;
  delete rest.token;
  if (typeof guest !== 'string' || !UUID.test(guest)) return json(400, { status: 'bad_request' });
  const write = deps.gifts.write(rest);
  if (!write) return json(400, { status: 'bad_request' });

  // The gift's case, from the list as the page shows it (FR-003).
  const read = await deps.rpc('shared_list', { p_token: token, p_guest: guest });
  if ('refused' in read) return refused(read);
  const list = read.data as RawGiftList | null;
  if (!list) return json(404, { status: 'not_shared' });
  if (list.type !== 'gift') return json(403, { status: 'read_only' });
  if (!list.can_edit || list.closed === true) return json(403, { status: 'read_only' });
  const { settings, gifts } = giftCases(list, deps.gifts);
  const gift = gifts.find((g) => g.id === write.gift);
  if (!gift) return json(410, { status: 'gone' });
  const base = { p_token: token, p_guest: guest, p_gift: gift.id };

  switch (write.op) {
    case 'claim': {
      // Case 3 is chip-in only; case 2 offers Buy it only while nobody has chipped in.
      if (gift.case === 3) return json(400, { status: 'invalid' });
      if (gift.raised_cents > 0) return json(409, { status: 'taken' });
      const r = await deps.rpc('gift_claim', { ...base, p_ordered: gift.case === 4 });
      if ('refused' in r) return refused(r);
      const answer = r.data as { status: string; held_until: string | null; new: boolean; delivery: unknown };
      if (answer.new) await safeTrack(deps, { event: 'gift_claimed', properties: { case: gift.case } });
      const delivery = gift.shop_url && answer.delivery ? deps.gifts.delivery(answer.delivery) : null;
      return json(200, { status: answer.status, held_until: answer.held_until, delivery });
    }
    case 'confirm': {
      if (gift.case === 3) return json(400, { status: 'invalid' });
      const r = await deps.rpc('gift_claim_confirm', base);
      if ('refused' in r) return refused(r);
      if ((r.data as { changed?: boolean }).changed) await safeTrack(deps, { event: 'gift_claim_confirmed', properties: {} });
      return json(200, { status: 'ordered' });
    }
    case 'chip_hold': {
      // "Chip in": the gift is the guest's for an hour while they send their part (no event: it
      // isn't a gift taken, and `gift_chip_in_sent` follows when they send).
      if (gift.case !== 2 && gift.case !== 3) return json(400, { status: 'invalid' });
      if (gift.price_cents !== null && gift.raised_cents >= gift.price_cents) return json(409, { status: 'taken' });
      const r = await deps.rpc('gift_chip_hold', base);
      if ('refused' in r) return refused(r);
      const answer = r.data as { held_until: string | null };
      return json(200, { status: 'held', held_until: answer.held_until, delivery: null });
    }
    case 'release': {
      const r = await deps.rpc('gift_claim_release', base);
      if ('refused' in r) return refused(r);
      if (r.data === true) await safeTrack(deps, { event: 'gift_claim_released', properties: { reason: 'guest' } });
      return json(200, { status: 'ok' });
    }
    case 'chip_in': {
      if (gift.case !== 2 && gift.case !== 3) return json(400, { status: 'invalid' });
      // Taken by someone else; the guest's own chip hold is what lets them send.
      if (gift.taken && gift.mine !== 'chipping') return json(409, { status: 'taken' });
      // Only an app the family offers (a way that checks out).
      if (!settings.ways.some((w) => w.app === write.app)) return json(400, { status: 'invalid' });
      const r = await deps.rpc('gift_chip_in', { ...base, p_amount_cents: write.amount_cents, p_currency: gift.currency ?? write.currency, p_way_app: write.app });
      if ('refused' in r) return refused(r);
      await safeTrack(deps, { event: 'gift_chip_in_sent', properties: { kind: deps.gifts.kind(write.app), share: write.share } });
      return json(200, { status: 'ok', chip_in: r.data });
    }
    case 'tell': {
      const r = await deps.rpc('gift_tell', {
        ...base,
        p_chip_in: write.chip_in,
        p_name: write.name,
        p_contact: write.contact,
        p_tracking: write.chip_in ? '' : write.tracking,
        p_message: write.message,
      });
      if ('refused' in r) return refused(r);
      if (r.data !== true) return json(409, { status: 'gone' });
      await safeTrack(deps, { event: 'gift_tell_sent', properties: { has_message: write.message.trim().length > 0 } });
      return json(200, { status: 'ok' });
    }
  }
}
