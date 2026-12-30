import type { z } from 'zod';
import { READ_ONLY_HINT, TRAKT_WEB, type PublicGiftRow, type PublicListType, type SourceList, type SourceTitleRef, type TitleKind } from '@cocon/schemas';
import type { RecipeListItem, SearchableTitle, StoredList, TitleWatch } from '@cocon/data';
import { getLanguage, strings } from '../strings';
import type { Client } from './supabase';

// Specs 112 and 115: lists people made (recipes, movies, wish lists), through our `list-sources` function (Trakt's key stays there).

const f = strings.lists.follow;

export const sourcesKey = (familyId: string, ...rest: readonly (string | number)[]) => ['list_sources', familyId, ...rest] as const;
/** How many families follow each of our public lists; under `lists`, so a change to one refetches it. */
// "public": a cache saved by an earlier version holds plain numbers under "followers".
export const followersKey = (familyId: string) => ['lists', familyId, 'public'] as const;

/** Spec 115: how many makers the family hid; under `list_sources`, so hiding one refetches it. */
export const hiddenMakersKey = (familyId: string) => sourcesKey(familyId, 'hidden');

export type SourceFailure = 'unavailable' | 'too_many' | 'not_found' | 'read_only';

/** One request to the function, its answer checked; a refusal by name, anything else as unavailable. */
export async function askSources<T>(client: Pick<Client, 'functions'>, body: Record<string, unknown>, answer: z.ZodType<T>): Promise<{ ok: true; data: T } | { ok: false; reason: SourceFailure }> {
  try {
    const { data, error } = await client.functions.invoke('list-sources', { body });
    if (error) {
      const context = (error as { context?: unknown }).context;
      const said = context instanceof Response ? ((await context.json().catch(() => null)) as { status?: unknown; hint?: unknown } | null) : null;
      const reason = said?.hint === READ_ONLY_HINT ? 'read_only' : said?.status === 'too_many' || said?.status === 'not_found' ? said.status : 'unavailable';
      return { ok: false, reason };
    }
    const parsed = answer.safeParse(data);
    return parsed.success ? { ok: true, data: parsed.data } : { ok: false, reason: 'unavailable' };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}

/** For a query: the answer, or a thrown refusal (`failure.message`). */
export async function loadSources<T>(client: Pick<Client, 'functions'>, body: Record<string, unknown>, answer: z.ZodType<T>): Promise<T> {
  const r = await askSources(client, body, answer);
  if (!r.ok) throw new Error(r.reason);
  return r.data;
}

/** Why a query of `loadSources` failed. */
export const failureOf = (error: Error | null): SourceFailure | null => (error ? (error.message === 'too_many' || error.message === 'not_found' ? error.message : 'unavailable') : null);

/** "980", "2.4k", "12k": Trakt's likes, short. */
export function shortCount(n: number): string {
  if (n < 1000) return String(n);
  const digits = n < 99_950 ? 1 : 0;
  return `${new Intl.NumberFormat(getLanguage(), { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n / 1000)}k`;
}

const popularity = (l: SourceList) => (l.likes !== null ? f.likes(shortCount(l.likes)) : l.follows ? f.follows(l.follows) : null);
const popularityLabel = (l: SourceList) => (l.likes !== null ? f.likesLabel(shortCount(l.likes)) : popularity(l));
const join = (parts: readonly (string | null)[]) => parts.filter(Boolean).join(strings.lists.join);

/** "12 recipes", "36 titles", "28 items". */
export const countText = (type: PublicListType, n: number) => (type === 'recipe' ? strings.lists.recipes.count(n) : type === 'movie' ? strings.lists.titles(n) : f.items(n));

/** Only Trakt is named: every other list is a Cocon family's (spec 115 FR-008). */
const sourceName = (l: Pick<SourceList, 'source'>) => (l.source === 'trakt' ? f.source.trakt : null);

/** "Les Martin · 12 recipes · 38 follow", "holly_jolly · Trakt · 36 titles · ♥ 2.4k", and as a screen reader says it. */
export function cardMeta(l: SourceList): { meta: string; metaLabel: string } {
  const start = [l.maker, sourceName(l), countText(l.type, l.count)];
  return { meta: join([...start, popularity(l)]), metaLabel: join([...start, popularityLabel(l)]) };
}

/** FR-005: "36 titles · ♥ 2.4k · updated 2 days ago". */
export function pageMeta(l: SourceList, now: number): string {
  const days = l.updated_at ? Math.floor(Math.max(0, now - Date.parse(l.updated_at)) / 86_400_000) : null;
  return join([countText(l.type, l.count), popularity(l), days === null ? null : f.updated(strings.time.daysAgo(days))]);
}

/** "By Les Martin", "By holly_jolly on Trakt"; "On Trakt" for Trakt's own. */
export const madeByLine = (l: Pick<SourceList, 'maker' | 'source'>) => (!l.maker ? f.onSource(f.source[l.source]) : l.source === 'trakt' ? f.byOn(l.maker, f.source.trakt) : f.by(l.maker));

/** The family's list that follows this one, among those the member sees. */
export const followOf = (lists: readonly StoredList[], source: string, ref: string) => lists.find((x) => x.follows_source === source && x.follows_ref === ref);

/** "Following · by Les Martin", over a followed list's name; "Following" without a maker. */
export const followedBy = (list: Pick<StoredList, 'follows_maker'>) => (list.follows_maker ? f.followingBy(list.follows_maker) : f.following);

export type InLists = ReadonlyMap<string, { list: string; watched: boolean }>;
const refKey = (t: { tmdb_id: number; kind: TitleKind }) => `${t.kind}:${t.tmdb_id}`;

/**
 * FR-005: which of a list's titles the family already has, in which of their lists (their own before
 * one they follow), and whether they watched it. `except`: the list that follows this very one.
 */
export function inOurLists(all: readonly SourceTitleRef[], lists: readonly StoredList[], names: readonly SearchableTitle[], watches: readonly TitleWatch[], except?: string): InLists {
  const byId = new Map(lists.filter((l) => l.id !== except).map((l) => [l.id, l]));
  const wanted = new Set(all.map(refKey));
  const watched = new Set(watches.map(refKey));
  const found = new Map<string, StoredList>();
  for (const t of names) {
    const list = byId.get(t.list_id);
    const key = refKey(t);
    if (!list || !wanted.has(key)) continue;
    const before = found.get(key);
    if (!before || (before.follows_source && !list.follows_source)) found.set(key, list);
  }
  return new Map([...found].map(([key, list]) => [key, { list: list.name, watched: watched.has(key) }]));
}

/** Another family's recipe in our Recipes: ours to change once saved, else the copy a followed list brings. */
export interface OurRecipe {
  id: string;
  saved: boolean;
}

/** Spec 115 FR-009: the recipes of other families we have, by their id there. A saved one wins (SC-005). */
export function ourRecipes(recipes: readonly Pick<RecipeListItem, 'id' | 'followed_from' | 'saved_from'>[]): ReadonlyMap<string, OurRecipe> {
  const ours = new Map<string, OurRecipe>();
  for (const r of recipes) if (r.followed_from) ours.set(r.followed_from, { id: r.id, saved: false });
  for (const r of recipes) if (r.saved_from) ours.set(r.saved_from, { id: r.id, saved: true });
  return ours;
}

/** FR-009 See it on Trakt. */
export const traktUrl = (ref: string) => `${TRAKT_WEB}/lists/${encodeURIComponent(ref)}`;

/**
 * FR-012: what Write to us opens with. Kept in memory rather than in the address, where a list's name
 * would reach the browser's history. Taken once.
 */
let draft: string | null = null;
export function draftReport(list: Pick<SourceList, 'name' | 'source' | 'ref'>) {
  draft = f.reportMessage(list.name, f.source[list.source], list.ref);
}
/** Spec 115 FR-016: the recipe's and its list's name and id, for whoever takes it down. */
export function draftRecipeReport(recipe: { id: string; name: string }, list: { ref: string; name: string } | null) {
  // None for a recipe still being cooked after its maker took it out of the list: its own id finds it.
  draft = f.reportRecipeMessage(recipe.name, recipe.id, list ? `${list.name} (${list.ref})` : '—');
}
export function takeReportDraft(): string | null {
  const mine = draft;
  draft = null;
  return mine;
}

/** Spec 116 FR-001: the family's search that found nothing, on its way to More recipes, in memory only. Taken once. */
let words: string | null = null;
export function carrySearch(query: string) {
  words = query;
}
export function takeSearch(): string | null {
  const mine = words;
  words = null;
  return mine;
}

/** A wish list's item on its way to a new list (Add to… › New list), in memory only. Taken once. */
let item: PublicGiftRow | null = null;
export function carryItem(gift: PublicGiftRow) {
  item = gift;
}
export function takeItem(): PublicGiftRow | null {
  const mine = item;
  item = null;
  return mine;
}
