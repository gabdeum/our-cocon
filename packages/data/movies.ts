import { PosterPath, TitleDetails, TitleKind, YouTubeKey } from '@cocon/schemas';
import { z } from 'zod';
import type { Db } from './client';

// Spec 109: a movie list's titles and the family's watches, read and written the same way by the
// app and (spec 111) the MCP server. RLS decides who sees an Only me list's titles; watches belong
// to the family's title, across lists (FR-001).

const Instant = z.iso.datetime({ offset: true });

const Stored = z.object({
  id: z.uuid(),
  list_id: z.uuid(),
  tmdb_id: z.int(),
  kind: TitleKind,
  title: z.string(),
  year: z.int().nullable(),
  runtime_min: z.int().nullable(),
  seasons: z.int().nullable(),
  genres: z.array(z.string()),
  top_cast: z.array(z.string()),
  director: z.string().nullable(),
  overview: z.string(),
  poster_path: PosterPath.nullable(),
  trailer_youtube_key: YouTubeKey.nullable(),
  created_by: z.uuid().nullable(),
  created_at: Instant,
  /** 'app' or the assistant's name ("Added by Eva via ChatGPT"). */
  source: z.string(),
  /** Spec 112: when a followed list's sync brought it; null for what was there at first. */
  new_at: Instant.nullable(),
});
export type StoredTitle = z.infer<typeof Stored>;

const COLUMNS = 'id, list_id, tmdb_id, kind, title, year, runtime_min, seasons, genres, top_cast, director, overview, poster_path, trailer_youtube_key, created_by, created_at, source, new_at';

/** A list's titles, most recently added first. */
export async function loadTitles(client: Pick<Db, 'from'>, listId: string): Promise<StoredTitle[]> {
  const { data, error } = await client.from('list_titles').select(COLUMNS).eq('list_id', z.uuid().parse(listId)).is('deleted_at', null).order('created_at', { ascending: false }).order('id');
  if (error) throw error;
  return z.array(Stored).parse(data);
}

/** One title (its page), or null when it's gone. */
export async function loadTitle(client: Pick<Db, 'from'>, id: string): Promise<StoredTitle | null> {
  const { data, error } = await client.from('list_titles').select(COLUMNS).eq('id', z.uuid().parse(id)).is('deleted_at', null).maybeSingle();
  if (error) throw error;
  return data ? Stored.parse(data) : null;
}

const Searchable = z.object({ id: z.uuid(), list_id: z.uuid(), tmdb_id: z.int(), kind: TitleKind, title: z.string(), top_cast: z.array(z.string()), director: z.string().nullable() });
export type SearchableTitle = z.infer<typeof Searchable>;

/** The API answers at most this many rows at once (supabase/config.toml, max_rows). */
const NAMES_PAGE = 1000;

/**
 * Every title's name, cast and director, by list: the Lists tab's detail and its search (FR-010),
 * and which lists have a title (spec 112). In pages: a few followed lists can pass 1,000 titles.
 */
export async function loadTitleNames(client: Pick<Db, 'from'>): Promise<SearchableTitle[]> {
  const all: SearchableTitle[] = [];
  for (;;) {
    const { data, error } = await client
      .from('list_titles')
      .select('id, list_id, tmdb_id, kind, title, top_cast, director')
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .order('id')
      .range(all.length, all.length + NAMES_PAGE - 1);
    if (error) throw error;
    all.push(...z.array(Searchable).parse(data));
    if (data.length < NAMES_PAGE) return all;
  }
}

/** FR-005: add a title with its details; one removed from this list before comes back. */
export async function addTitle(client: Pick<Db, 'rpc'>, listId: string, details: TitleDetails): Promise<string> {
  const { data, error } = await client.rpc('add_list_title', { p_list: z.uuid().parse(listId), p_title: TitleDetails.parse(details) });
  if (error) throw error;
  return z.uuid().parse(data);
}

/** Take a title off its list (soft: Undo brings it back; watches stay), or Undo. */
export async function removeTitle(client: Pick<Db, 'from'>, id: string, removed = true): Promise<void> {
  const { data, error } = await client
    .from('list_titles')
    .update({ deleted_at: removed ? new Date().toISOString() : null })
    .eq('id', z.uuid().parse(id))
    .select('id');
  if (error) throw error;
  if (data.length === 0) throw new Error('title_not_found');
}

const Watch = z.object({
  id: z.uuid(),
  tmdb_id: z.int(),
  kind: TitleKind,
  /** YYYY-MM-DD. */
  watched_on: z.iso.date(),
  /** members.id */
  who: z.array(z.uuid()),
  created_by: z.uuid().nullable(),
});
export type TitleWatch = z.infer<typeof Watch>;

/** The family's watches of the titles the member sees (FR-001), newest first. */
export async function loadTitleWatches(client: Pick<Db, 'from'>): Promise<TitleWatch[]> {
  const { data, error } = await client.from('title_watches').select('id, tmdb_id, kind, watched_on, who, created_by').order('watched_on', { ascending: false }).order('id');
  if (error) throw error;
  return z.array(Watch).parse(data);
}

export const MarkWatchedResult = z.enum(['added', 'already', 'merged']);
export type MarkWatchedResult = z.infer<typeof MarkWatchedResult>;

/**
 * FR-004, FR-006: log a watch. No day: today in the family's time zone, once a day for the family
 * (SC-002); a day ("Other day"): who watched join that day's watch. No one named: the whole family.
 */
export async function markWatched(
  client: Pick<Db, 'rpc'>,
  title: { tmdb_id: number; kind: TitleKind },
  opts: { on?: string; who?: readonly string[] } = {},
): Promise<MarkWatchedResult> {
  const { data, error } = await client.rpc('mark_title_watched', {
    p_tmdb_id: title.tmdb_id,
    p_kind: title.kind,
    ...(opts.on ? { p_on: z.iso.date().parse(opts.on) } : {}),
    ...(opts.who ? { p_who: z.array(z.uuid()).parse(opts.who) } : {}),
  });
  if (error) throw error;
  return MarkWatchedResult.parse(data);
}

/** FR-006: change a watch's day or who watched. Throws `watch_taken` when that day already has one. */
export async function updateWatch(client: Pick<Db, 'from'>, id: string, change: { watched_on: string; who: readonly string[] }): Promise<void> {
  const { data, error } = await client
    .from('title_watches')
    .update({ watched_on: z.iso.date().parse(change.watched_on), who: z.array(z.uuid()).min(1).parse(change.who) })
    .eq('id', z.uuid().parse(id))
    .select('id');
  if (error) throw error.code === '23505' ? new Error('watch_taken') : error;
  if (data.length === 0) throw new Error('watch_not_found');
}

/** FR-006: delete a watch. */
export async function deleteWatch(client: Pick<Db, 'from'>, id: string): Promise<void> {
  const { error } = await client.from('title_watches').delete().eq('id', z.uuid().parse(id));
  if (error) throw error;
}
