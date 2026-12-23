// Generated from packages/schemas by `node scripts/function-schemas.mjs` (spec 090). Do not edit by hand.
import { z } from 'npm:zod@4.6.7';
import { PosterPath, TitleDetails, TitleKind, TitleLanguage, TMDB_ID } from './movies.ts';

// Spec 112: movie lists people made, to follow or copy: other Cocon families' public lists and
// Trakt's. What the app asks the `list-sources` Edge Function and what it answers, which gets a copy
// (scripts/function-schemas.mjs). Limits match supabase/migrations/*_follow_movie_lists.sql.

export const ListSource = z.enum(['cocon', 'trakt']);
export type ListSource = z.infer<typeof ListSource>;

/** The Cocon list's id, or Trakt's (a number). */
export const ListSourceRef = z.union([z.uuid(), z.string().regex(/^[1-9][0-9]{0,11}$/)]);

/** Trakt's website, for "See it on Trakt". */
export const TRAKT_WEB = 'https://trakt.tv';

/** FR-012: only lists with this many titles show in Lists to follow. */
export const SOURCE_TITLES_MIN = 5;
/** FR-002: a Trakt member's list needs this many likes (Trakt's own don't). */
export const TRAKT_LIKES_MIN = 25;
/** A followed or copied list keeps the first of these (build plan NC-16). */
export const SOURCE_TITLES_MAX = 500;
/** FR-005: a list's page shows this many rows at a time. */
export const PREVIEW_PAGE = 50;
export const LIST_QUERY_MAX = 100;

export const PUBLIC_NAME_MAX = 40;
export const PUBLIC_ABOUT_MAX = 120;

/** FR-003: "For the season". `trakt`: what Trakt is searched for; `terms`: any of them in a Cocon list. */
export const SEASONS_TO_FOLLOW = {
  christmas: { months: [12], trakt: 'Christmas', terms: ['christmas', 'noel', 'navidad'] },
  halloween: { months: [10], trakt: 'Halloween', terms: ['halloween'] },
  valentine: { months: [2], trakt: 'Valentine', terms: ['valentine', 'saint valentin', 'san valentin'] },
  summer: { months: [7, 8], trakt: 'Summer', terms: ['summer', 'ete', 'verano'] },
} as const;
export type SeasonToFollow = keyof typeof SEASONS_TO_FOLLOW;

/** The season of a month (1–12), or null when it has none and the row is hidden. */
export function seasonToFollow(month: number): SeasonToFollow | null {
  const found = Object.entries(SEASONS_TO_FOLLOW).find(([, s]) => (s.months as readonly number[]).includes(month));
  return found ? (found[0] as SeasonToFollow) : null;
}

const Ask = { source: ListSource, ref: ListSourceRef, language: TitleLanguage };

/** Each source has its own kind of id. */
export const isSourceRef = (source: ListSource, ref: string): boolean => (source === 'cocon') === ref.includes('-');

/** What the app sends the function. The nightly job sends `sync_due`, with the service key. */
export const ListSourcesRequest = z.discriminatedUnion('op', [
  /** `month`: the family's, 1 to 12. */
  z.strictObject({ op: z.literal('browse'), month: z.int().min(1).max(12), language: TitleLanguage }),
  z.strictObject({ op: z.literal('search'), query: z.string().trim().min(1).max(LIST_QUERY_MAX), language: TitleLanguage }),
  z.strictObject({ op: z.literal('preview'), ...Ask, offset: z.int().min(0).max(SOURCE_TITLES_MAX) }),
  z.strictObject({ op: z.literal('follow'), ...Ask }),
  z.strictObject({ op: z.literal('copy'), ...Ask }),
  z.strictObject({ op: z.literal('sync'), list_id: z.uuid() }),
  z.strictObject({ op: z.literal('publish'), list_id: z.uuid() }),
  z.strictObject({ op: z.literal('sync_due') }),
]).refine((r) => !('source' in r) || isSourceRef(r.source, r.ref));
export type ListSourcesRequest = z.infer<typeof ListSourcesRequest>;

/** A list before following it, without its titles. */
export const SourceList = z.strictObject({
  source: ListSource,
  ref: ListSourceRef,
  name: z.string().min(1).max(80),
  /** Null: one of Trakt's own lists. */
  maker: z.string().min(1).max(80).nullable(),
  about: z.string().max(500).nullable(),
  titles: z.int().min(0),
  /** Trakt's hearts; null for a Cocon list. */
  likes: z.int().min(0).nullable(),
  /** How many families follow it; null for a Trakt list. */
  follows: z.int().min(0).nullable(),
  updated_at: z.string().nullable(),
  posters: z.array(PosterPath).max(5),
});
export type SourceList = z.infer<typeof SourceList>;

/** `trakt`: false when it couldn't be reached; the Cocon lists still show. */
export const BrowseResult = z.strictObject({ season: z.array(SourceList), popular: z.array(SourceList), trakt: z.boolean() });
export type BrowseResult = z.infer<typeof BrowseResult>;
export const SearchListsResult = z.strictObject({ lists: z.array(SourceList), trakt: z.boolean() });
export type SearchListsResult = z.infer<typeof SearchListsResult>;

export const SourceTitleRef = z.strictObject({ tmdb_id: TMDB_ID, kind: TitleKind });
export type SourceTitleRef = z.infer<typeof SourceTitleRef>;

/** FR-005: a list's page. `all`: every title it has, for "{n} already in your lists"; `items`: the rows asked for. */
export const SourceListPage = z.strictObject({ list: SourceList, all: z.array(SourceTitleRef).max(SOURCE_TITLES_MAX), items: z.array(TitleDetails).max(PREVIEW_PAGE) });
export type SourceListPage = z.infer<typeof SourceListPage>;

export const SavedSourceList = z.strictObject({ list_id: z.uuid() });
/** `fresh`: read less than 6 hours ago; `ended`: not shared any more, so it's now the family's own copy. */
export const SyncResult = z.strictObject({ result: z.enum(['synced', 'fresh', 'ended']) });

/** FR-006: a followed list syncs when it's opened if its last sync is older than this. */
export const SYNC_AFTER_HOURS = 6;
/** "New in this list" shows for this long. */
export const NEW_TITLE_DAYS = 7;

/** Whether a title a sync brought is still "New in this list". */
export function isNewTitle(newAt: string | null, now: number): boolean {
  return newAt !== null && now - Date.parse(newAt) < NEW_TITLE_DAYS * 86_400_000;
}
