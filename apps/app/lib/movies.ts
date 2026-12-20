import { useQuery } from '@tanstack/react-query';
import { todayIn } from '@cocon/calendar';
import { TitleDetails, TitleSearchResult, type TitleKind, type TitleLanguage, type TitleFilters } from '@cocon/schemas';
import { loadCalendarSettings, type StoredTitle } from '@cocon/data';
import { calendarSettingsKey } from './calendar-header';
import { useSession } from './session';
import { getLanguage, strings } from '../strings';
import type { Client } from './supabase';

// Spec 109: Movies & series lists in the app. Query keys start with `list_titles`, so a live change
// to a title or a watch (lib/sync.tsx maps `title_watches` here) refetches the list and the page.

export const titlesKey = (familyId: string, listId: string) => ['list_titles', familyId, 'list', listId] as const;
export const titleKeyOne = (familyId: string, id: string) => ['list_titles', familyId, 'one', id] as const;
export const titleWatchesKey = (familyId: string) => ['list_titles', familyId, 'watches'] as const;
/** Every title's name, cast and director, for the Lists tab (its detail and search). */
export const titleNamesKey = (familyId: string) => ['list_titles', familyId, 'names'] as const;

type Functions = Pick<Client, 'functions'>;

/** FR-002, FR-012: TMDB answers in the app's language (English for any other). */
export const titleLanguage = (): TitleLanguage => getLanguage();

export type TitlesFailure = 'unavailable' | 'too_many' | 'not_found';

/** The function's refusal, from its status ("too_many", "not_found"); anything else reads as unavailable. */
async function failure(error: unknown): Promise<TitlesFailure> {
  const context = (error as { context?: unknown } | null)?.context;
  if (context instanceof Response) {
    const body = (await context.json().catch(() => null)) as { status?: unknown } | null;
    if (body?.status === 'too_many' || body?.status === 'not_found') return body.status;
  }
  return 'unavailable';
}

/** FR-005: titles and people from the film database, through our server (the key stays there). */
export async function searchTitles(client: Functions, query: string): Promise<{ ok: true; result: TitleSearchResult } | { ok: false; reason: TitlesFailure }> {
  try {
    const { data, error } = await client.functions.invoke('titles', { body: { op: 'search', query: query.trim(), language: titleLanguage() } });
    if (error) return { ok: false, reason: await failure(error) };
    const parsed = TitleSearchResult.safeParse(data);
    return parsed.success ? { ok: true, result: parsed.data } : { ok: false, reason: 'unavailable' };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}

/** FR-005: what a title keeps, before it's added. */
export async function fetchTitleDetails(client: Functions, title: { tmdb_id: number; kind: TitleKind }): Promise<{ ok: true; details: TitleDetails } | { ok: false; reason: TitlesFailure }> {
  try {
    const { data, error } = await client.functions.invoke('titles', { body: { op: 'details', tmdb_id: title.tmdb_id, kind: title.kind, language: titleLanguage() } });
    if (error) return { ok: false, reason: await failure(error) };
    const parsed = TitleDetails.safeParse(data);
    return parsed.success ? { ok: true, details: parsed.data } : { ok: false, reason: 'unavailable' };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}

const m = strings.lists.movies;

const utc = (date: string) => {
  const [y, mo, d] = date.split('-').map(Number);
  return Date.UTC(y ?? 1970, (mo ?? 1) - 1, d ?? 1);
};

/** "Nov 14, 2026" / "14 nov. 2026": a watch's day, in the app's language. */
export function watchDay(date: string): string {
  return new Intl.DateTimeFormat(getLanguage(), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(utc(date));
}

/** "Oct 2026": when a title was added. */
export function addedMonth(iso: string): string {
  return new Intl.DateTimeFormat(getLanguage(), { month: 'short', year: 'numeric' }).format(new Date(iso));
}

/** "1 h 46", "3 seasons" (OC-MovieDetail). */
export function titleLength(t: Pick<StoredTitle, 'kind' | 'runtime_min' | 'seasons'>): string | null {
  if (t.kind === 'series') return t.seasons ? m.page.seasons(t.seasons) : null;
  return t.runtime_min ? m.page.hours(Math.floor(t.runtime_min / 60), t.runtime_min % 60) : null;
}

/** "2024 · Movie · 1 h 46" (the title page's line). */
export function titleLine(t: Pick<StoredTitle, 'kind' | 'year' | 'runtime_min' | 'seasons'>): string {
  return [t.year ? String(t.year) : null, m.kind[t.kind], titleLength(t)].filter(Boolean).join(strings.lists.join);
}

/** "2000–now", "up to 1999": the Filters' year range in the list's count line. */
export function yearsText(f: Pick<TitleFilters, 'from' | 'to'>): string | null {
  if (f.from !== null && f.to !== null) return m.yearsBetween(f.from, f.to);
  if (f.from !== null) return m.yearsFrom(f.from);
  if (f.to !== null) return m.yearsTo(f.to);
  return null;
}

/**
 * FR-004: today in the family's home time zone (this phone's until the family has one), the day the
 * database stamps a watch with, so the eye greys out on the same day it does.
 */
export function useFamilyToday(): string {
  const { state, client } = useSession();
  const familyId = state.status === 'ready' ? state.family.id : '';
  const settings = useQuery({ queryKey: calendarSettingsKey(familyId), queryFn: () => loadCalendarSettings(client), enabled: familyId !== '' });
  return todayIn(settings.data?.homeTimeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone);
}
