// Generated from packages/schemas by `node scripts/function-schemas.mjs` (spec 090). Do not edit by hand.
import { z } from 'npm:zod@4.6.7';

// Spec 109: Movies & series lists. A title's details come from TMDB through the `titles` Edge
// Function (FR-002); the app keeps them in `list_titles`. A watch belongs to the family's title,
// across lists (FR-001). Shared by the app, the Edge Function and (spec 111) the MCP server; limits
// match supabase/migrations/*_movies.sql. Imports only zod: the `titles` function gets a copy
// (scripts/function-schemas.mjs). The list page's logic is in movie-list.ts.

export const TitleKind = z.enum(['movie', 'series']);
export type TitleKind = z.infer<typeof TitleKind>;

/** TMDB's image path ("/abc123.jpg"); posterUrl builds the address. */
export const PosterPath = z.string().regex(/^\/[A-Za-z0-9_-]{1,64}\.(jpg|png)$/);
/** A YouTube video key, so the trailer link is always youtube.com's. */
export const YouTubeKey = z.string().regex(/^[A-Za-z0-9_-]{6,20}$/);

export const TMDB_ID = z.int().min(1).max(2_147_483_647);

/** What a title keeps (FR-001): `add_list_title`'s input and the details the function returns. */
export const TitleDetails = z.strictObject({
  tmdb_id: TMDB_ID,
  kind: TitleKind,
  title: z.string().trim().min(1).max(300),
  year: z.int().min(1870).max(2100).nullable(),
  runtime_min: z.int().min(1).max(2000).nullable(),
  seasons: z.int().min(1).max(500).nullable(),
  genres: z.array(z.string().min(1).max(60)).max(10),
  /** The top 4 (the spec's `cast`). */
  top_cast: z.array(z.string().min(1).max(200)).max(4),
  director: z.string().min(1).max(200).nullable(),
  overview: z.string().max(4000),
  poster_path: PosterPath.nullable(),
  /** FR-006: "Watch the trailer" only when TMDB has a YouTube trailer (SC-004). */
  trailer_youtube_key: YouTubeKey.nullable(),
});
export type TitleDetails = z.infer<typeof TitleDetails>;

/** One title in a search result. */
export const FoundTitle = z.strictObject({
  tmdb_id: TMDB_ID,
  kind: TitleKind,
  title: z.string().min(1).max(300),
  year: z.int().nullable(),
  poster_path: PosterPath.nullable(),
});
export type FoundTitle = z.infer<typeof FoundTitle>;

/** FR-005: a search finds titles and people; a person shows their known titles. */
export const FoundPerson = z.strictObject({
  tmdb_id: TMDB_ID,
  name: z.string().min(1).max(200),
  known_for: z.array(FoundTitle).max(10),
});
export type FoundPerson = z.infer<typeof FoundPerson>;

export const TitleSearchResult = z.strictObject({
  titles: z.array(FoundTitle).max(20),
  people: z.array(FoundPerson).max(5),
});
export type TitleSearchResult = z.infer<typeof TitleSearchResult>;

/** FR-002, FR-012: the app's language picks TMDB's; anything else falls back to English. */
export const TitleLanguage = z.enum(['en', 'fr', 'es']);
export type TitleLanguage = z.infer<typeof TitleLanguage>;
export const TMDB_LANGUAGE: Record<TitleLanguage, string> = { en: 'en-US', fr: 'fr-FR', es: 'es-ES' };

export const TITLE_QUERY_MAX = 100;

/** What the app sends the `titles` function. */
export const TitlesRequest = z.discriminatedUnion('op', [
  z.strictObject({ op: z.literal('search'), query: z.string().trim().min(1).max(TITLE_QUERY_MAX), language: TitleLanguage }),
  z.strictObject({ op: z.literal('details'), tmdb_id: TMDB_ID, kind: TitleKind, language: TitleLanguage }),
]);
export type TitlesRequest = z.infer<typeof TitlesRequest>;

/** A poster's address on TMDB's image server (public, no key). */
export function posterUrl(path: string, width: 'w185' | 'w342' | 'w500' = 'w342'): string {
  return `https://image.tmdb.org/t/p/${width}${path}`;
}

/** The trailer on YouTube (FR-006). */
export function trailerUrl(key: string): string {
  return `https://www.youtube.com/watch?v=${encodeURIComponent(key)}`;
}
