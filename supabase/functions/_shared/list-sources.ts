// Generated from packages/schemas by `node scripts/function-schemas.mjs` (spec 090). Do not edit by hand.
import { z } from 'npm:zod@4.6.7';
import { PosterPath, TitleDetails, TitleKind, TitleLanguage, TMDB_ID } from './movies.ts';

// Specs 112 and 115: lists people made, to follow or copy: other Cocon families' public lists
// (recipes, movies, wish lists) and Trakt's (movies). What the app asks the `list-sources` Edge Function and what it answers, which gets a copy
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
/** Spec 116 FR-005: a search's recipes come this many at a time, up to this many. */
export const RECIPE_SEARCH_PAGE = 20;
export const RECIPE_SEARCH_MAX = 500;
/** Spec 115 FR-007: a recipe or wish list needs this many to show in Lists to follow (the database checks). */
export const PUBLIC_ITEMS_MIN = 3;

/** Spec 115: the kinds of list that can be public and followed. Notes never are. */
export const PublicListType = z.enum(['recipe', 'movie', 'gift']);
export type PublicListType = z.infer<typeof PublicListType>;
/** FR-008: Lists to follow's chips. */
export const FollowKind = z.enum(['all', ...PublicListType.options]);
export type FollowKind = z.infer<typeof FollowKind>;

export const PUBLIC_NAME_MAX = 40;
/** Spec 115 FR-007: how much a public list needs to be in Lists to follow (`_public_list_ready`). */
export const PUBLIC_MIN: Record<PublicListType, number> = { movie: 5, recipe: 3, gift: 3 };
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

/** Spec 115: which rows of `followed_photos` are asked for: recipes, or wish lists. */
export const PhotoOwner = z.enum(['recipe', 'gift']);
/** At most this many recipes' or lists' photos in one request. */
export const PHOTO_IDS_MAX = 100;

/**
 * What the app sends the function. The nightly job sends `sync_due`, with the service key. An app from
 * before spec 115 leaves `kind` out of browse and search and `v` out of preview: it gets movie lists
 * only, as it knows them.
 */
export const ListSourcesRequest = z.discriminatedUnion('op', [
  /** `month`: the family's, 1 to 12. */
  z.strictObject({ op: z.literal('browse'), month: z.int().min(1).max(12), language: TitleLanguage, kind: FollowKind.optional() }),
  z.strictObject({ op: z.literal('search'), query: z.string().trim().min(1).max(LIST_QUERY_MAX), language: TitleLanguage, kind: FollowKind.optional() }),
  z.strictObject({ op: z.literal('preview'), ...Ask, offset: z.int().min(0).max(SOURCE_TITLES_MAX), v: z.literal(2).optional() }),
  z.strictObject({ op: z.literal('follow'), ...Ask }),
  z.strictObject({ op: z.literal('copy'), ...Ask }),
  z.strictObject({ op: z.literal('sync'), list_id: z.uuid() }),
  z.strictObject({ op: z.literal('publish'), list_id: z.uuid() }),
  /** Another family's recipe before saving it (spec 115 FR-009), and Save. */
  z.strictObject({ op: z.literal('recipe'), recipe_id: z.uuid() }),
  z.strictObject({ op: z.literal('save_recipe'), recipe_id: z.uuid(), language: TitleLanguage }),
  /** Spec 116 More recipes: single recipes (and, on the first page, lists). Without `query`, the popular ones. */
  z.strictObject({ op: z.literal('recipes'), query: z.string().trim().min(1).max(LIST_QUERY_MAX).optional(), offset: z.int().min(0).max(RECIPE_SEARCH_MAX - RECIPE_SEARCH_PAGE) }),
  /** Links to the photos of the family's followed recipes or wish lists (FR-006). */
  z.strictObject({ op: z.literal('photos'), of: PhotoOwner, ids: z.array(z.uuid()).min(1).max(PHOTO_IDS_MAX) }),
  z.strictObject({ op: z.literal('sync_due') }),
]).refine((r) => !('source' in r) || isSourceRef(r.source, r.ref));
export type ListSourcesRequest = z.infer<typeof ListSourcesRequest>;

/** A link to another family's photo, valid an hour, without its host: it says nothing of whose it is (FR-006). */
export const PhotoLink = z.string().regex(/^\/functions\/v1\/list-sources\?photo=[A-Za-z0-9_-]+$/);

/** A list before following it, without what's in it. */
export const SourceList = z.strictObject({
  type: PublicListType,
  source: ListSource,
  ref: ListSourceRef,
  name: z.string().min(1).max(80),
  /** Null: one of Trakt's own lists. */
  maker: z.string().min(1).max(80).nullable(),
  about: z.string().max(500).nullable(),
  /** Its titles, recipes or items. */
  count: z.int().min(0),
  /** Trakt's hearts; null for a Cocon list. */
  likes: z.int().min(0).nullable(),
  /** How many families follow it; null for a Trakt list. */
  follows: z.int().min(0).nullable(),
  updated_at: z.string().nullable(),
  /** A movie list's first posters. */
  posters: z.array(PosterPath).max(5),
  /** The first photos of a recipe or wish list. */
  photos: z.array(PhotoLink).max(5),
});
export type SourceList = z.infer<typeof SourceList>;

/** `trakt`: false when it couldn't be reached; the Cocon lists still show. */
export const BrowseResult = z.strictObject({ season: z.array(SourceList), popular: z.array(SourceList), trakt: z.boolean() });
export type BrowseResult = z.infer<typeof BrowseResult>;
export const SearchListsResult = z.strictObject({ lists: z.array(SourceList), trakt: z.boolean() });
export type SearchListsResult = z.infer<typeof SearchListsResult>;

export const SourceTitleRef = z.strictObject({ tmdb_id: TMDB_ID, kind: TitleKind });
export type SourceTitleRef = z.infer<typeof SourceTitleRef>;

/** Spec 115: a recipe of a public list, as its row shows it. */
export const PublicRecipeRow = z.strictObject({ id: z.uuid(), name: z.string(), total_minutes: z.int().nullable(), serves: z.int().min(1), photo: PhotoLink.nullable() });
export type PublicRecipeRow = z.infer<typeof PublicRecipeRow>;
/** Spec 116: one found by a search, with who made it ("Shown as"). */
export const FoundRecipe = PublicRecipeRow.extend({ maker: z.string().min(1).max(80) });
export type FoundRecipe = z.infer<typeof FoundRecipe>;
/** `total`: how many the search found. `lists`: recipe lists, on the first page only. */
export const MoreRecipesResult = z.strictObject({ recipes: z.array(FoundRecipe).max(RECIPE_SEARCH_PAGE), total: z.int().min(0), lists: z.array(SourceList) });
export type MoreRecipesResult = z.infer<typeof MoreRecipesResult>;
/** An item of a public wish list. */
export const PublicGiftRow = z.strictObject({
  id: z.uuid(),
  name: z.string(),
  price_cents: z.int().nullable(),
  currency: z.string().nullable(),
  shop_url: z.string().regex(/^https:\/\/\S+$/).nullable(),
  shop_name: z.string().nullable(),
  tags: z.array(z.string()),
  photo: PhotoLink.nullable(),
});
export type PublicGiftRow = z.infer<typeof PublicGiftRow>;

/**
 * FR-005: a list's page. `all`: everything in it, for "{n} already in your lists" and "{n} already in
 * our recipes"; `items`: the rows asked for.
 */
export const SourceListPage = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('movie'), list: SourceList, all: z.array(SourceTitleRef).max(SOURCE_TITLES_MAX), items: z.array(TitleDetails).max(PREVIEW_PAGE) }),
  z.strictObject({ type: z.literal('recipe'), list: SourceList, all: z.array(z.uuid()).max(SOURCE_TITLES_MAX), items: z.array(PublicRecipeRow).max(PREVIEW_PAGE) }),
  z.strictObject({ type: z.literal('gift'), list: SourceList, all: z.array(z.uuid()).max(SOURCE_TITLES_MAX), items: z.array(PublicGiftRow).max(PREVIEW_PAGE) }),
]);
export type SourceListPage = z.infer<typeof SourceListPage>;

export const SavedPublicRecipe = z.strictObject({ recipe_id: z.uuid() });
/** The links by the path the family's rows have for them. */
export const FollowedPhotos = z.strictObject({ photos: z.record(z.string(), PhotoLink) });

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
