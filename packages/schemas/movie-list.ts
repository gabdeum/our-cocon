import { z } from 'zod';
import { TitleKind } from './movies';
import { normalizeText, searchWords } from './search';

// Spec 109: a Movies & series list's page: search, chips, filters, sort and watch counts. Shared by
// the app and (spec 111) the MCP server.

// --- The list page (FR-003, FR-004, FR-007) -------------------------------------------------------

/** A title as the list page shows it. */
export interface ListedTitle {
  id: string;
  tmdb_id: number;
  kind: TitleKind;
  title: string;
  year: number | null;
  genres: readonly string[];
  top_cast: readonly string[];
  director: string | null;
  created_at: string;
}

/** A watch of the family's title (FR-001). */
export interface TitleWatchLike {
  tmdb_id: number;
  kind: TitleKind;
  watched_on: string;
}

/** Where a title's watches are: by `${kind}:${tmdb_id}`. */
export const titleKey = (t: { kind: TitleKind; tmdb_id: number }) => `${t.kind}:${t.tmdb_id}`;

export interface WatchSummary {
  /** How many times the family watched it. */
  count: number;
  /** The last day (YYYY-MM-DD), or null when never. */
  last: string | null;
}

/** Each title's watch count and last day. */
export function watchSummaries(watches: readonly TitleWatchLike[]): Map<string, WatchSummary> {
  const out = new Map<string, WatchSummary>();
  for (const w of watches) {
    const key = titleKey(w);
    const s = out.get(key) ?? { count: 0, last: null };
    s.count += 1;
    if (s.last === null || w.watched_on > s.last) s.last = w.watched_on;
    out.set(key, s);
  }
  return out;
}

/** FR-003, SC-003: every word of the query in the title, a cast member or the director. */
export function titleMatches(t: Pick<ListedTitle, 'title' | 'top_cast' | 'director'>, query: string): boolean {
  const words = searchWords(query);
  if (words.length === 0) return true;
  const fields = [t.title, ...t.top_cast, t.director ?? ''].map(normalizeText);
  return words.every((w) => fields.some((f) => f.includes(w)));
}

/** The first cast member or director the query names, for "With {name}" (OC-Movies). */
export function personHit(t: Pick<ListedTitle, 'top_cast' | 'director'>, query: string): string | null {
  const words = searchWords(query);
  if (words.length === 0) return null;
  return [...t.top_cast, ...(t.director ? [t.director] : [])].find((p) => words.every((w) => normalizeText(p).includes(w))) ?? null;
}

/** FR-003's chips: All, To watch (never watched), Series. */
export const TitleChip = z.enum(['all', 'to_watch', 'series']);
export type TitleChip = z.infer<typeof TitleChip>;

export const TitleSort = z.enum(['added', 'watched', 'year', 'az']);
export type TitleSort = z.infer<typeof TitleSort>;

/** FR-007 (OC-MovieFilters). */
export const TitleFilters = z.strictObject({
  type: z.enum(['both', 'movie', 'series']),
  /** Release year, inclusive; null: open. */
  from: z.int().min(1870).max(2100).nullable(),
  to: z.int().min(1870).max(2100).nullable(),
  genres: z.array(z.string()).max(30),
  sort: TitleSort,
});
export type TitleFilters = z.infer<typeof TitleFilters>;
export const NO_TITLE_FILTERS: TitleFilters = { type: 'both', from: null, to: null, genres: [], sort: 'added' };

/** "Filters · {n}": how many filters differ from none (sort included). */
export function titleFilterCount(f: TitleFilters): number {
  return (f.type !== 'both' ? 1 : 0) + (f.from !== null || f.to !== null ? 1 : 0) + (f.genres.length > 0 ? 1 : 0) + (f.sort !== 'added' ? 1 : 0);
}

/** OC-MovieFilters' decade chips: each sets the year range it covers. */
export const DECADES = [
  { id: '2020s', from: 2020, to: null },
  { id: '2010s', from: 2010, to: 2019 },
  { id: '2000s', from: 2000, to: 2009 },
  { id: '1990s', from: 1990, to: 1999 },
  { id: 'older', from: null, to: 1989 },
] as const;
export type Decade = (typeof DECADES)[number]['id'];

/** The year range the picked decades cover together (from the earliest to the latest). */
export function decadesRange(picked: readonly Decade[]): { from: number | null; to: number | null } {
  const ds = DECADES.filter((d) => picked.includes(d.id));
  if (ds.length === 0) return { from: null, to: null };
  const from = ds.some((d) => d.from === null) ? null : Math.min(...ds.map((d) => d.from ?? 0));
  const to = ds.some((d) => d.to === null) ? null : Math.max(...ds.map((d) => d.to ?? 0));
  return { from, to };
}

/** The decades a year range covers exactly, for the chips' selected state. */
export function rangeDecades(from: number | null, to: number | null): Decade[] {
  if (from === null && to === null) return [];
  return DECADES.filter((d) => (from === null || (d.from !== null && d.from >= from)) && (to === null || (d.to !== null && d.to <= to))).map((d) => d.id);
}

/**
 * The list page's titles (FR-003, FR-004, FR-007): the chip, the search, then the filters, sorted.
 * Most recently added first by default; Last watched puts never-watched titles last.
 */
export function arrangeTitles<T extends ListedTitle>(
  titles: readonly T[],
  watches: ReadonlyMap<string, WatchSummary>,
  opts: { chip: TitleChip; query: string; filters: TitleFilters },
): T[] {
  const { chip, query, filters: f } = opts;
  const kept = titles.filter((t) => {
    if (chip === 'to_watch' && (watches.get(titleKey(t))?.count ?? 0) > 0) return false;
    if (chip === 'series' && t.kind !== 'series') return false;
    if (f.type !== 'both' && t.kind !== f.type) return false;
    if (f.from !== null && (t.year === null || t.year < f.from)) return false;
    if (f.to !== null && (t.year === null || t.year > f.to)) return false;
    if (f.genres.length > 0 && !t.genres.some((g) => f.genres.includes(g))) return false;
    return titleMatches(t, query);
  });
  const added = (a: T, b: T) => b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id);
  const byTitle = (a: T, b: T) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }) || added(a, b);
  const sorters: Record<TitleSort, (a: T, b: T) => number> = {
    added,
    az: byTitle,
    year: (a, b) => (b.year ?? -1) - (a.year ?? -1) || byTitle(a, b),
    watched: (a, b) => {
      const la = watches.get(titleKey(a))?.last ?? '';
      const lb = watches.get(titleKey(b))?.last ?? '';
      return lb.localeCompare(la) || added(a, b);
    },
  };
  return [...kept].sort(sorters[f.sort]);
}

/** Every genre in the list, A–Z: the Filters sheet's Genre chips. */
export function listGenres(titles: readonly Pick<ListedTitle, 'genres'>[]): string[] {
  return [...new Set(titles.flatMap((t) => t.genres))].sort((a, b) => a.localeCompare(b));
}
