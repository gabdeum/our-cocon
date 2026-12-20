import { describe, expect, it } from 'vitest';
import { arrangeTitles, decadesRange, listGenres, NO_TITLE_FILTERS, personHit, rangeDecades, titleFilterCount, titleMatches, watchSummaries, type ListedTitle } from './movie-list';
import { posterUrl, TitleDetails, TitlesRequest, trailerUrl } from './movies';

const t = (over: Partial<ListedTitle> & Pick<ListedTitle, 'id' | 'title'>): ListedTitle => ({
  tmdb_id: Number(over.id.replace(/\D/g, '') || 1),
  kind: 'movie',
  year: 2024,
  genres: [],
  top_cast: [],
  director: null,
  created_at: '2026-12-01T10:00:00Z',
  ...over,
});

const dune = t({ id: 't1', title: 'Dune: Part Two', year: 2024, genres: ['Sci-fi'], top_cast: ['Timothée Chalamet', 'Zendaya', 'Florence Pugh'], director: 'Denis Villeneuve', created_at: '2026-12-05T10:00:00Z' });
const oppen = t({ id: 't2', title: 'Oppenheimer', year: 2023, genres: ['Drama'], top_cast: ['Cillian Murphy', 'Emily Blunt', 'Florence Pugh'], director: 'Christopher Nolan', created_at: '2026-12-04T10:00:00Z' });
const bear = t({ id: 't3', title: 'The Bear', kind: 'series', year: 2022, genres: ['Drama'], top_cast: ['Jeremy Allen White'], director: 'Christopher Storer', created_at: '2026-12-03T10:00:00Z' });
const old = t({ id: 't4', title: 'Amélie', year: 2001, genres: ['Romance', 'Comedy'], top_cast: ['Audrey Tautou'], director: 'Jean-Pierre Jeunet', created_at: '2026-12-02T10:00:00Z' });
const all = [old, bear, oppen, dune];

describe('search (FR-003, SC-003)', () => {
  it("finds every title an actor is in", () => {
    const found = arrangeTitles(all, new Map(), { chip: 'all', query: 'pugh', filters: NO_TITLE_FILTERS });
    expect(found.map((x) => x.title)).toEqual(['Dune: Part Two', 'Oppenheimer']);
  });
  it('matches titles and directors too, accents and case ignored', () => {
    expect(titleMatches(old, 'amelie')).toBe(true);
    expect(titleMatches(bear, 'storer')).toBe(true);
    expect(titleMatches(dune, 'timothee chalamet')).toBe(true);
    expect(titleMatches(dune, 'nolan')).toBe(false);
  });
  it('says which person matched, for "With {name}"', () => {
    expect(personHit(oppen, 'blunt')).toBe('Emily Blunt');
    expect(personHit(bear, 'storer')).toBe('Christopher Storer');
    expect(personHit(oppen, 'oppen')).toBeNull();
  });
});

describe('chips and watches (FR-004)', () => {
  const watches = watchSummaries([
    { tmdb_id: 2, kind: 'movie', watched_on: '2026-11-14' },
    { tmdb_id: 2, kind: 'movie', watched_on: '2026-12-15' },
    { tmdb_id: 4, kind: 'movie', watched_on: '2025-01-04' },
  ]);
  it('counts a title\'s watches and keeps the last day', () => {
    expect(watches.get('movie:2')).toEqual({ count: 2, last: '2026-12-15' });
  });
  it('To watch is what the family never watched; Series only series', () => {
    expect(arrangeTitles(all, watches, { chip: 'to_watch', query: '', filters: NO_TITLE_FILTERS }).map((x) => x.id)).toEqual(['t1', 't3']);
    expect(arrangeTitles(all, watches, { chip: 'series', query: '', filters: NO_TITLE_FILTERS }).map((x) => x.id)).toEqual(['t3']);
  });
  it('sorts by last watched, never-watched last', () => {
    const f = { ...NO_TITLE_FILTERS, sort: 'watched' as const };
    expect(arrangeTitles(all, watches, { chip: 'all', query: '', filters: f }).map((x) => x.id)).toEqual(['t2', 't4', 't1', 't3']);
  });
});

describe('filters (FR-007)', () => {
  it('by type, year range and any of the genres', () => {
    const f = { ...NO_TITLE_FILTERS, type: 'movie' as const, from: 2000, to: 2023, genres: ['Drama', 'Comedy'] };
    expect(arrangeTitles(all, new Map(), { chip: 'all', query: '', filters: f }).map((x) => x.id)).toEqual(['t2', 't4']);
    expect(titleFilterCount(f)).toBe(3);
  });
  it('sorts by year and A–Z', () => {
    expect(arrangeTitles(all, new Map(), { chip: 'all', query: '', filters: { ...NO_TITLE_FILTERS, sort: 'year' } }).map((x) => x.id)).toEqual(['t1', 't2', 't3', 't4']);
    expect(arrangeTitles(all, new Map(), { chip: 'all', query: '', filters: { ...NO_TITLE_FILTERS, sort: 'az' } }).map((x) => x.title)).toEqual(['Amélie', 'Dune: Part Two', 'Oppenheimer', 'The Bear']);
  });
  it('turns decade chips into a year range and back', () => {
    expect(decadesRange(['2010s', '2020s'])).toEqual({ from: 2010, to: null });
    expect(decadesRange(['1990s', 'older'])).toEqual({ from: null, to: 1999 });
    expect(rangeDecades(2010, null)).toEqual(['2020s', '2010s']);
    expect(rangeDecades(null, null)).toEqual([]);
  });
  it('lists the genres A–Z', () => {
    expect(listGenres(all)).toEqual(['Comedy', 'Drama', 'Romance', 'Sci-fi']);
  });
});

describe('what goes to and from the film database (FR-002)', () => {
  it('builds poster and trailer addresses from TMDB paths and YouTube keys only', () => {
    expect(posterUrl('/abc.jpg', 'w185')).toBe('https://image.tmdb.org/t/p/w185/abc.jpg');
    expect(trailerUrl('dQw4w9WgXcQ')).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    const base = { tmdb_id: 1, kind: 'movie', title: 'X', year: null, runtime_min: null, seasons: null, genres: [], top_cast: [], director: null, overview: '' } as const;
    expect(TitleDetails.safeParse({ ...base, poster_path: 'https://evil.example/x.jpg', trailer_youtube_key: null }).success).toBe(false);
    expect(TitleDetails.safeParse({ ...base, poster_path: null, trailer_youtube_key: 'javascript:alert(1)' }).success).toBe(false);
    expect(TitleDetails.safeParse({ ...base, poster_path: '/a.jpg', trailer_youtube_key: 'dQw4w9WgXcQ' }).success).toBe(true);
  });
  it('takes a search or a details request in a supported language', () => {
    expect(TitlesRequest.safeParse({ op: 'search', query: 'paddington', language: 'fr' }).success).toBe(true);
    expect(TitlesRequest.safeParse({ op: 'search', query: '  ', language: 'en' }).success).toBe(false);
    expect(TitlesRequest.safeParse({ op: 'details', tmdb_id: 1, kind: 'series', language: 'de' }).success).toBe(false);
  });
});
