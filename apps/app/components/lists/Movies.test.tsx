// Spec 109 in the app (OC-Movies, OC-MovieDetail, OC-MovieFilters): the list page with its search,
// chips and Watched eye (FR-003, FR-004, SC-003), the Filters sheet (FR-007), adding from the film
// database (FR-005), the title page (FR-006, SC-004) and the shared view (FR-009).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import type { SharedMovieListResponse } from '@cocon/schemas';
import type { StoredList, StoredTitle, TitleWatch } from '@cocon/data';
import { alex, fakeTracker, flush, gabriel, notFollowed } from '../../test/fakes';
import { render } from '../../test/render';
import { expectAccessible } from '../../test/axe';
import { ToastProvider } from '../../lib/toast';
import { SharedMovieList } from '../shared/SharedMovieList';
import { MovieList, type MovieListProps } from './MovieList';
import { TitlePage, type TitlePageProps } from './TitlePage';
import { SEARCH_DELAY_MS, TitleSearchSheet } from './TitleSearchSheet';

// The shared page's ends line comes from the grocery share helpers, which open links and the clipboard.
vi.mock('expo-linking', () => ({ createURL: (p: string) => `ourcocon://${p}` }));
vi.mock('expo-clipboard', () => ({ setStringAsync: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const listId = '00000000-0000-4000-8000-000000000001';
const TODAY = '2026-12-20';
const list: StoredList = {
  id: listId,
  type: 'movie',
  name: 'Movie night',
  visibility: 'family',
  body: '',
  settings: {},
  edited_by: gabriel.user_id,
  edited_at: '2026-12-16T10:00:00Z',
  edited_via_link: false,
  ...notFollowed,
  created_by: gabriel.user_id,
  created_at: '2026-12-15T10:00:00Z',
  source: 'app',
};
const title = (n: number, over: Partial<StoredTitle> = {}): StoredTitle => ({
  id: `00000000-0000-4000-8000-0000000001${String(n).padStart(2, '0')}`,
  list_id: listId,
  tmdb_id: 100 + n,
  kind: 'movie',
  title: `Title ${n}`,
  year: 2024,
  runtime_min: 106,
  seasons: null,
  genres: ['Family'],
  top_cast: [],
  director: null,
  overview: '',
  poster_path: null,
  trailer_youtube_key: null,
  created_by: gabriel.user_id,
  created_at: `2026-12-${String(n).padStart(2, '0')}T10:00:00Z`,
  source: 'app',
  new_at: null,
  ...over,
});
const dune = title(5, { title: 'Dune: Part Two', genres: ['Sci-fi'], top_cast: ['Timothée Chalamet', 'Zendaya', 'Florence Pugh'], director: 'Denis Villeneuve' });
const oppen = title(4, { title: 'Oppenheimer', year: 2023, genres: ['Drama'], top_cast: ['Cillian Murphy', 'Emily Blunt', 'Florence Pugh'], director: 'Christopher Nolan' });
const bear = title(3, { title: 'The Bear', kind: 'series', runtime_min: null, seasons: 3, year: 2022, genres: ['Drama'], top_cast: ['Jeremy Allen White'] });
const paddington = title(2, { title: 'Paddington in Peru', top_cast: ['Ben Whishaw', 'Hugh Bonneville'] });
const watch = (t: StoredTitle, day: string, n = 1): TitleWatch => ({ id: `00000000-0000-4000-8000-0000000002${String(n).padStart(2, '0')}`, tmdb_id: t.tmdb_id, kind: t.kind, watched_on: day, who: [gabriel.id], created_by: gabriel.user_id });

describe('Movie list page (spec 109 FR-003, FR-004)', () => {
  const setup = (over: Partial<MovieListProps> = {}) => {
    const props: MovieListProps = {
      list,
      titles: [dune, oppen, bear, paddington],
      watches: [watch(paddington, '2026-11-14', 1), watch(paddington, TODAY, 2)],
      today: TODAY,
      tracker: fakeTracker(),
      online: true,
      onBack: vi.fn(),
      onShare: vi.fn(),
      onSettings: vi.fn(),
      onAdd: vi.fn(),
      onOpen: vi.fn(),
      onMark: vi.fn(async () => true),
      ...over,
    };
    render(<MovieList {...props} />, { wrapper: ToastProvider });
    return props;
  };

  it('eyebrow, title, search, Filters, the three chips; rows with type, genre and cast; Add', async () => {
    const props = setup();
    expect(screen.getByText('Movies & series')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Movie night', level: 1 })).toBeTruthy();
    expect(screen.getByRole('searchbox', { name: 'Search titles, actors, directors' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Filters' })).toBeTruthy();
    for (const chip of ['All', 'To watch', 'Series']) expect(screen.getByRole('button', { name: chip })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Watched' })).toBeNull();
    const rows = screen.getAllByRole('listitem');
    // Most recently added first.
    ['Dune: Part Two', 'Oppenheimer', 'The Bear', 'Paddington in Peru'].forEach((name, i) => expect(rows[i]?.textContent).toContain(name));
    expect(screen.getByText('Movie · Sci-fi')).toBeTruthy();
    expect(screen.getByText('Series · Drama')).toBeTruthy();
    expect(screen.getByText('With Timothée Chalamet, Zendaya')).toBeTruthy();
    fireEvent.click(screen.getByRole('link', { name: /^Oppenheimer/ }));
    expect(props.onOpen).toHaveBeenCalledWith(oppen);
    fireEvent.click(screen.getByRole('button', { name: 'Add a movie or series' }));
    expect(props.onAdd).toHaveBeenCalledOnce();
    await expectAccessible();
  });

  it('the eye logs a watch for today, then greys out with "Already marked watched today"', async () => {
    const props = setup();
    // Watched today already: greyed, and the row says how many times.
    expect(screen.getByText('Watched today · 2×')).toBeTruthy();
    const done = screen.getByRole('button', { name: 'Already marked watched today' });
    expect(done.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Mark Dune: Part Two as watched today' }));
    expect(props.onMark).toHaveBeenCalledWith(dune);
    expect(screen.getAllByRole('button', { name: 'Already marked watched today' })).toHaveLength(2);
    await flush();
    // Counted once saved.
    expect(props.tracker.track).toHaveBeenCalledWith('title_watched', { from: 'row' });
  });

  it('a mark that fails is not counted', async () => {
    const props = setup({ onMark: vi.fn(async () => false) });
    fireEvent.click(screen.getByRole('button', { name: 'Mark Dune: Part Two as watched today' }));
    await flush();
    expect(props.tracker.track).not.toHaveBeenCalledWith('title_watched', expect.anything());
  });

  it('"Last watched {date}" for an earlier watch; To watch is what was never watched; Series only series', () => {
    setup({ watches: [watch(oppen, '2026-11-14')] });
    expect(screen.getByText('Last watched Nov 14, 2026')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'To watch' }));
    expect(screen.queryByText('Oppenheimer')).toBeNull();
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: 'Series' }));
    expect(screen.getAllByRole('listitem').map((r) => r.textContent)).toEqual([expect.stringContaining('The Bear')]);
  });

  it("SC-003: an actor's name finds every title they're in, the row says who matched", () => {
    setup();
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'pugh' } });
    const rows = screen.getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(screen.getAllByText('With Florence Pugh')).toHaveLength(2);
    expect(screen.getByText('2 shown')).toBeTruthy();
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'nobody at all' } });
    expect(screen.getByText('Nothing matches. Try another name, or clear the filters.')).toBeTruthy();
  });

  it('opens searched for a name tapped on a title page', () => {
    setup({ initialQuery: 'Villeneuve' });
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
  });

  it('Filters (FR-007): type, decades, genre and sort; "Filters · n" and the count line', async () => {
    const props = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Filters' }));
    const sheet = await screen.findByRole('dialog', { name: 'Filters' });
    expect(sheet.textContent).toContain('Release year');
    fireEvent.click(screen.getByRole('button', { name: 'Movies' }));
    fireEvent.click(screen.getByRole('button', { name: '2020s' }));
    expect((screen.getByLabelText('From') as HTMLInputElement).value).toBe('2020');
    fireEvent.click(screen.getByRole('button', { name: 'Drama' }));
    fireEvent.click(screen.getByRole('button', { name: 'A–Z' }));
    fireEvent.click(screen.getByRole('button', { name: 'Show 1 title' }));
    expect(props.tracker.track).toHaveBeenCalledWith('titles_filtered', { count: 4 });
    expect(screen.getByRole('button', { name: 'Filters · 4' })).toBeTruthy();
    expect(screen.getAllByRole('listitem').map((r) => r.textContent)).toEqual([expect.stringContaining('Oppenheimer')]);
    expect(screen.getByText('1 shown · 2020–now · Drama')).toBeTruthy();
  });

  it('empty list; offline: no eye, no Add', () => {
    setup({ titles: [], online: false });
    expect(screen.getByText('No movies or series yet.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add a movie or series' }).getAttribute('aria-disabled')).toBe('true');
  });
});

describe('Adding a title (FR-005)', () => {
  const found = { tmdb_id: 516729, kind: 'movie' as const, title: 'Paddington in Peru', year: 2024, poster_path: null };
  const person = { tmdb_id: 3, name: 'Ben Whishaw', known_for: [{ tmdb_id: 104, kind: 'movie' as const, title: 'Title 4', year: 2023, poster_path: null }] };

  it('searches titles and people, adds with a tap ("Added"); a title already in the list says so', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const search = vi.fn(async () => ({ ok: true as const, result: { titles: [found], people: [person] } }));
    const onAdd = vi.fn(async () => 'added' as const);
    render(<TitleSearchSheet search={search} inList={new Set(['movie:104'])} onAdd={onAdd} onClose={vi.fn()} />, { wrapper: ToastProvider });
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search movies, series and people' }), { target: { value: 'paddington' } });
    await act(() => vi.advanceTimersByTimeAsync(SEARCH_DELAY_MS));
    expect(search).toHaveBeenCalledWith('paddington');
    expect(screen.getByText('2024 · Movie')).toBeTruthy();
    expect(screen.getByText('Ben Whishaw · known for')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Title 4, In the list' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add Paddington in Peru' }));
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(onAdd).toHaveBeenCalledWith(found, 'search');
    expect(screen.getByRole('button', { name: 'Paddington in Peru, Added' })).toBeTruthy();
  });

  it('the film database down: "Couldn\'t reach the film database. Try again."; no results: says so', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const search = vi.fn(async (q: string) => (q === 'x' ? { ok: false as const, reason: 'unavailable' as const } : { ok: true as const, result: { titles: [], people: [] } }));
    render(<TitleSearchSheet search={search} inList={new Set()} onAdd={vi.fn()} onClose={vi.fn()} />, { wrapper: ToastProvider });
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'x' } });
    await act(() => vi.advanceTimersByTimeAsync(SEARCH_DELAY_MS));
    expect(screen.getByText("Couldn't reach the film database. Try again.")).toBeTruthy();
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'zzzz' } });
    await act(() => vi.advanceTimersByTimeAsync(SEARCH_DELAY_MS));
    expect(screen.getByText('No titles match “zzzz”.')).toBeTruthy();
  });
});

describe('Title page (FR-006)', () => {
  const setup = (over: Partial<TitlePageProps> = {}) => {
    const props: TitlePageProps = {
      title: { ...paddington, overview: 'Paddington heads to Peru.', director: 'Dougal Wilson', genres: ['Family', 'Comedy'], trailer_youtube_key: 'NTvudSGfHRI', source: 'chatgpt', created_by: alex.user_id, created_at: '2026-10-12T10:00:00Z' },
      listName: 'Movie night',
      watches: [watch(paddington, '2026-11-14', 1), { ...watch(paddington, '2026-10-26', 2), who: [gabriel.id, alex.id] }],
      members: [gabriel, alex],
      today: TODAY,
      weekStartsOn: 1,
      tracker: fakeTracker(),
      online: true,
      onBack: vi.fn(),
      onWatchedToday: vi.fn(async () => true),
      onAddWatch: vi.fn(async () => 'saved' as const),
      onUpdateWatch: vi.fn(async () => 'saved' as const),
      onDeleteWatch: vi.fn(async () => true),
      onFind: vi.fn(),
      onRemove: vi.fn(),
      openUrl: vi.fn(),
      ...over,
    };
    render(<TitlePage {...props} />, { wrapper: ToastProvider });
    return props;
  };

  it('title, line, genres, overview, cast and director (a name runs the search), watch log, trailer, added by', async () => {
    const props = setup();
    expect(screen.getByRole('heading', { name: 'Paddington in Peru', level: 1 })).toBeTruthy();
    expect(screen.getByText('2024 · Movie · 1 h 46')).toBeTruthy();
    expect(screen.getByText('Comedy')).toBeTruthy();
    expect(screen.getByText('Paddington heads to Peru.')).toBeTruthy();
    expect(screen.getByText('Directed by Dougal Wilson · tap a name to find more of their films in your lists')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Find Ben Whishaw in your lists' }));
    expect(props.onFind).toHaveBeenCalledWith('Ben Whishaw');
    expect(screen.getByText('Watched 2 times')).toBeTruthy();
    expect(screen.getByText('Last time: Nov 14, 2026')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Watch the trailer' }));
    expect(props.openUrl).toHaveBeenCalledWith('https://www.youtube.com/watch?v=NTvudSGfHRI');
    expect(props.tracker.track).toHaveBeenCalledWith('title_trailer_opened', {});
    expect(screen.getByText('Added by Alex via ChatGPT · Oct 2026')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Watched it today' }));
    expect(props.onWatchedToday).toHaveBeenCalledOnce();
    await flush();
    expect(props.tracker.track).toHaveBeenCalledWith('title_watched', { from: 'page' });
    await expectAccessible();
  });

  it('SC-004: no trailer, no trailer button; watched today: the button is greyed', () => {
    setup({ title: { ...paddington, trailer_youtube_key: null }, watches: [watch(paddington, TODAY)] });
    expect(screen.queryByRole('button', { name: 'Watch the trailer' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Watched today' }).getAttribute('aria-disabled')).toBe('true');
  });

  it('"Other day" logs a watch on a picked day with the whole family; a watch can be changed or deleted', async () => {
    const props = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Other day' }));
    await screen.findByRole('dialog', { name: 'Other day' });
    fireEvent.click(screen.getByRole('button', { name: /Dec 18/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(props.onAddWatch).toHaveBeenCalledWith({ watched_on: '2026-12-18', who: [gabriel.id, alex.id] }));
    await waitFor(() => expect(props.tracker.track).toHaveBeenCalledWith('title_watched', { from: 'other_day' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Other day' })).toBeNull());

    fireEvent.click(screen.getByRole('button', { name: 'Change the watch of Oct 26, 2026' }));
    await screen.findByRole('dialog', { name: 'Change this watch' });
    fireEvent.click(screen.getByRole('button', { name: 'Delete this watch' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(props.onDeleteWatch).toHaveBeenCalledWith(expect.any(String)));
  });

  it('⋯ › Remove from the list', async () => {
    const props = setup();
    fireEvent.click(screen.getByRole('button', { name: 'More for Paddington in Peru' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Remove from the list' }));
    expect(props.onRemove).toHaveBeenCalledOnce();
  });
});

describe('Shared movie list (FR-009)', () => {
  const shared: SharedMovieListResponse = {
    type: 'movie',
    name: 'Movie night',
    shared_by: ['Gabriel', 'Eva'],
    can_edit: false,
    access: 'look',
    duration: 'none',
    expires_at: null,
    titles: [
      { id: dune.id, kind: 'movie', title: 'Dune: Part Two', year: 2024, runtime_min: 166, seasons: null, genres: ['Sci-fi'], top_cast: ['Zendaya'], director: null, poster_path: null, watched: true },
      { id: bear.id, kind: 'series', title: 'The Bear', year: 2022, runtime_min: null, seasons: 3, genres: ['Drama'], top_cast: [], director: null, poster_path: null, watched: false },
    ],
  };

  it('view only: the titles, the same chips, a Watched tag, no eye', async () => {
    render(<SharedMovieList list={shared} use24h={false} onEdit={vi.fn()} search={vi.fn()} />, { wrapper: ToastProvider });
    expect(screen.queryByRole('button', { name: /More for|Add a movie/ })).toBeNull();
    expect(screen.getByText('Shared by Gabriel & Eva')).toBeTruthy();
    expect(screen.getAllByText('Watched')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /as watched today/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'To watch' }));
    expect(screen.getAllByRole('listitem').map((r) => r.textContent)).toEqual([expect.stringContaining('The Bear')]);
    await expectAccessible();
    fireEvent.click(screen.getByRole('button', { name: 'Series' }));
    fireEvent.click(screen.getByRole('button', { name: 'All' }));
    expect(screen.queryByText('Nothing here yet.')).toBeNull();
  });

  it('spec 120: with Edit, adds a title from the film database and takes one off, with Undo', async () => {
    const onEdit = vi.fn().mockResolvedValue('ok');
    const found = (tmdb_id: number, title: string) => ({ tmdb_id, kind: 'movie' as const, title, year: 2017, poster_path: null });
    const search = vi.fn().mockResolvedValue({ ok: true, result: { titles: [found(7, 'Dune: Part Two'), found(8, 'Paddington 2')], people: [] } });
    const titles = shared.titles.map((t, i) => (i === 0 ? { ...t, tmdb_id: 7 } : t));
    render(<SharedMovieList list={{ ...shared, access: 'edit', titles }} use24h={false} onEdit={onEdit} search={search} />, { wrapper: ToastProvider });
    expect(screen.getByText('You can edit')).toBeTruthy();
    await expectAccessible();
    fireEvent.click(screen.getByRole('button', { name: 'More for The Bear' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Remove from the list' }));
    await waitFor(() => expect(onEdit).toHaveBeenCalledWith({ op: 'title_delete', title: bear.id }));
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(onEdit).toHaveBeenCalledWith({ op: 'title_restore', title: bear.id }));

    fireEvent.click(screen.getByRole('button', { name: 'Add a movie or series' }));
    fireEvent.change(screen.getByLabelText('Search movies, series and people'), { target: { value: 'pad' } });
    expect(await screen.findByRole('button', { name: 'Dune: Part Two, In the list' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add Paddington 2' }));
    await waitFor(() => expect(onEdit).toHaveBeenCalledWith({ op: 'title_add', tmdb_id: 8, kind: 'movie', language: 'en' }));
    expect(await screen.findByRole('button', { name: 'Paddington 2, Added' })).toBeTruthy();

    onEdit.mockResolvedValue('full');
    search.mockResolvedValue({ ok: true, result: { titles: [found(9, 'Up')], people: [] } });
    fireEvent.change(screen.getByLabelText('Search movies, series and people'), { target: { value: 'up' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Add Up' }));
    expect(await screen.findByText('This list is full.')).toBeTruthy();
  });
});
