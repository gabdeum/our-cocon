// Spec 105 on the Lists tab (OC-Lists): Pinned / All lists (FR-004), search and chips from 6 lists
// with the matched words (FR-005, SC-003), the row's ⋮ menu (FR-006) and two columns from 600
// (FR-014). The model is in lib/lists.test.ts.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { StoredList } from '@cocon/data';
import { alex, fakeTracker, gabriel, notFollowed } from '../../test/fakes';
import { render } from '../../test/render';
import { expectAccessible } from '../../test/axe';
import { BottomSheet, Text } from '@cocon/ui';

const dims = vi.hoisted(() => ({ width: 390, height: 844 }));
vi.mock('react-native', async (actual) => ({ ...(await actual<typeof import('react-native')>()), useWindowDimensions: () => ({ ...dims, scale: 2, fontScale: 1 }) }));

const { ListsScreen, LIST_SEARCH_DEBOUNCE_MS, LIST_SEARCH_TRACK_MS } = await import('./ListsScreen');
type Props = Parameters<typeof ListsScreen>[0];

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  dims.width = 390;
});

const now = Date.parse('2026-12-16T12:00:00Z');
let n = 0;
function list(over: Partial<StoredList> = {}): StoredList {
  n += 1;
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
    type: 'classic',
    name: `List ${n}`,
    visibility: 'family',
    body: '',
    settings: {},
    edited_by: alex.user_id,
    edited_at: new Date(now - 2 * 3_600_000).toISOString(),
    edited_via_link: false,
    ...notFollowed,
    created_by: gabriel.user_id,
    created_at: new Date(now - n * 60_000).toISOString(),
    source: 'app',
    ...over,
  };
}

const jobs = list({ name: 'Weekend jobs', body: '- [x] Clear the gutters\n- [ ] Fix the tap washer\n- [ ] Pump the tyres' });
const packing = list({ name: 'Packing for Brittany', body: 'Sun cream\nThe Pugh book' });

function setup(over: Partial<Props> = {}) {
  const tracker = fakeTracker();
  const props: Props = {
    lists: [jobs, packing],
    groceries: { toBuy: 7, names: ['Milk'], shopper: null },
    pins: [],
    members: [gabriel, alex],
    me: gabriel.user_id,
    tracker,
    onOpen: vi.fn(),
    onNew: vi.fn(),
    onPin: vi.fn(),
    onShare: vi.fn(),
    onSettings: vi.fn(),
    onDelete: vi.fn(),
    now,
    ...over,
  };
  render(<ListsScreen {...props} />);
  return { props, tracker };
}

const rows = () => screen.getAllByRole('button').filter((b) => b.getAttribute('aria-label') === null && b.textContent !== 'New');

describe('Lists tab (spec 105)', () => {
  it('FR-004: Groceries pinned first, then All lists, each with its detail line', async () => {
    setup();
    expect(screen.getAllByRole('heading').map((h) => h.textContent)).toEqual(['Lists', 'Pinned', 'All lists']);
    expect(screen.getByText('7 items to buy')).toBeTruthy();
    expect(screen.getByText('1 of 3 done')).toBeTruthy();
    expect(screen.getByText('Edited by Alex · 2 h ago')).toBeTruthy();
    // Under 6 lists, no search.
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(screen.queryByLabelText('Search lists')).toBeNull();
    await expectAccessible();
  });

  it('FR-007: New opens New list; a row opens its list', () => {
    const { props } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'New list' }));
    expect(props.onNew).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByText('Weekend jobs'));
    expect(props.onOpen).toHaveBeenCalledWith(expect.objectContaining({ key: jobs.id, kind: 'classic' }), 'tab');
    expect(rows().length).toBeGreaterThan(0);
  });

  it('FR-006: the ⋮ menu: Share, Pin to top, List settings, Delete list; Groceries: Share and Unpin', () => {
    const { props } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'More for Weekend jobs' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Weekend jobs' })).getByText('Share'));
    // Spec 106: a family list is shared like Groceries.
    expect(props.onShare).toHaveBeenCalledWith(expect.objectContaining({ key: jobs.id }));
    fireEvent.click(screen.getByRole('button', { name: 'More for Weekend jobs' }));
    const sheet = screen.getByRole('dialog', { name: 'Weekend jobs' });
    fireEvent.click(within(sheet).getByText('Pin to top'));
    expect(props.onPin).toHaveBeenCalledWith(expect.objectContaining({ key: jobs.id }), true);

    fireEvent.click(screen.getByRole('button', { name: 'More for Weekend jobs' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Weekend jobs' })).getByRole('button', { name: 'Delete list' }));
    expect(props.onDelete).toHaveBeenCalledWith(expect.objectContaining({ key: jobs.id }));

    fireEvent.click(screen.getByRole('button', { name: 'More for Groceries' }));
    const g = screen.getByRole('dialog', { name: 'Groceries' });
    expect(within(g).getByText('Share')).toBeTruthy();
    expect(within(g).getByText('Unpin')).toBeTruthy();
    expect(within(g).queryByText('List settings')).toBeNull();
    expect(within(g).queryByRole('button', { name: 'Delete list' })).toBeNull();
    fireEvent.click(within(g).getByText('Unpin'));
    expect(props.onPin).toHaveBeenCalledWith(expect.objectContaining({ key: 'groceries' }), false);
  });

  it('Sheet to sheet: Share takes the menu’s place in the same sheet, Back returns, and ⋮ opens again', () => {
    const page = vi.fn((which: string, entry: { name: string }, ways: { close: () => void }) => (
      <BottomSheet visible title={`${which} ${entry.name}`} closeLabel="Close" onClose={ways.close}>
        <Text>Anyone with the link</Text>
      </BottomSheet>
    ));
    setup({ menuPage: page });
    fireEvent.click(screen.getByRole('button', { name: 'More for Weekend jobs' }));
    const sheet = screen.getByTestId('sheet');
    fireEvent.click(within(sheet).getByText('Share'));
    // The same sheet: the menu's rows gave way to the share page, with Back before its title.
    expect(screen.getAllByTestId('sheet')).toHaveLength(1);
    expect(screen.getByTestId('sheet')).toBe(sheet);
    expect(screen.getByText('share Weekend jobs')).toBeTruthy();
    expect(within(sheet).queryByText('Pin to top')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByTestId('sheet')).toBe(sheet);
    expect(within(sheet).getByText('Pin to top')).toBeTruthy();
    // List settings the same way; closing from the page closes the menu, which opens again.
    fireEvent.click(within(sheet).getByText('List settings'));
    expect(screen.getByText('settings Weekend jobs')).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' })[0] as HTMLElement);
    expect(screen.queryByTestId('sheet')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'More for Weekend jobs' }));
    expect(within(screen.getByTestId('sheet')).getByText('Share')).toBeTruthy();
  });

  it('spec 106 FR-004: no Share on an Only me list', () => {
    const secret = list({ name: 'Surprise for Eva', visibility: 'private', created_by: gabriel.user_id });
    setup({ lists: [jobs, secret] });
    fireEvent.click(screen.getByRole('button', { name: 'More for Surprise for Eva' }));
    expect(within(screen.getByRole('dialog', { name: 'Surprise for Eva' })).queryByText('Share')).toBeNull();
  });

  it('spec 120: lists other cocons share, in their own group, found by name and by kind', () => {
    const theirs = { id: 'j1', token: 't', guest: 'g', type: 'recipe' as const, name: 'Sunday recipes', shared_by: ['Nina'], access: 'edit' as const, items: 12, ours: [], created_at: '' };
    const onOpenJoined = vi.fn();
    const more = [1, 2, 3].map((i) => list({ name: `More ${i}` }));
    setup({ lists: [jobs, packing, ...more], joined: [theirs], onOpenJoined });
    expect(screen.getByRole('heading', { name: 'Shared with us' })).toBeTruthy();
    fireEvent.click(screen.getByText('Shared by Nina · 12 recipes'));
    expect(onOpenJoined).toHaveBeenCalledWith(theirs, 'tab');
    fireEvent.click(screen.getByRole('button', { name: 'Recipes' }));
    expect(screen.queryByText('Weekend jobs')).toBeNull();
    expect(screen.getByText('Sunday recipes')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Notes' }));
    expect(screen.queryByText('Sunday recipes')).toBeNull();
  });

  it('spec 106: the "Shared" chip shows the lists with a live link', () => {
    const more = [1, 2, 3, 4].map((i) => list({ name: `More ${i}` }));
    setup({ lists: [jobs, packing, ...more], shared: new Set([jobs.id]) });
    fireEvent.click(screen.getByRole('button', { name: 'Shared' }));
    expect(screen.getByText('Weekend jobs')).toBeTruthy();
    expect(screen.queryByText('Packing for Brittany')).toBeNull();
  });

  it('FR-005, SC-003: from 6 lists, search finds a word inside a list, marks it, and says how many', async () => {
    vi.useFakeTimers();
    const many = [jobs, packing, list(), list(), list()];
    const { tracker } = setup({ lists: many });
    // Only the Notes chip besides All: the family has no other type yet.
    expect(screen.getAllByRole('button', { pressed: false }).map((b) => b.textContent)).toContain('Notes');
    expect(screen.queryByText('Gifts')).toBeNull();

    fireEvent.change(screen.getByLabelText('Search lists'), { target: { value: 'tap' } });
    await act(async () => void vi.advanceTimersByTime(LIST_SEARCH_DEBOUNCE_MS));
    expect(screen.getByText('1 list · 1 item matches')).toBeTruthy();
    expect(screen.getByText('tap')).toBeTruthy();
    expect(screen.queryByText('Packing for Brittany')).toBeNull();
    await act(async () => void vi.advanceTimersByTime(LIST_SEARCH_TRACK_MS));
    expect(tracker.track).toHaveBeenCalledWith('list_searched', { results: 1, filter: 'all' });
    expect(JSON.stringify(tracker.track.mock.calls)).not.toContain('tap');

    fireEvent.change(screen.getByLabelText('Search lists'), { target: { value: 'zebra' } });
    await act(async () => void vi.advanceTimersByTime(LIST_SEARCH_DEBOUNCE_MS));
    expect(screen.getByText('Nothing matches “zebra”. Try another word, or clear the search.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(screen.getByText('Weekend jobs')).toBeTruthy();
  });

  it('FR-014: two columns of the same rows from 600', () => {
    dims.width = 768;
    setup({ pins: [{ list_key: 'groceries', pinned_at: null }] });
    expect(screen.getByText('Weekend jobs')).toBeTruthy();
    expect(screen.getByText('Groceries')).toBeTruthy();
  });
});

it('spec 114 FR-011: recipe lists count their recipes, have a chip, and are found by a recipe’s name', async () => {
  vi.useFakeTimers();
  const dinners = list({ name: 'Weeknight dinners', type: 'recipe' });
  setup({ lists: [jobs, packing, dinners, list(), list(), list()], recipes: new Map([[dinners.id, ['Leek quiche', 'Tomato soup']]]) });
  expect(screen.getByText('2 recipes')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Notes' })).toBeTruthy();
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'quiche' } });
  act(() => vi.advanceTimersByTime(LIST_SEARCH_DEBOUNCE_MS));
  expect(screen.getByText('Weeknight dinners')).toBeTruthy();
  expect(screen.queryByText('Weekend jobs')).toBeNull();
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: '' } });
  fireEvent.click(screen.getByRole('button', { name: 'Recipes' }));
  expect(screen.getByText('Weeknight dinners')).toBeTruthy();
  expect(screen.queryByText('Weekend jobs')).toBeNull();
});

describe('Find lists to follow, one kind at a time (spec 119)', () => {
  // Every kind, so every chip shows; one more for the search and chips (6 lists with Groceries).
  const lists = [jobs, packing, list({ type: 'recipe', name: 'Dinners' }), list({ type: 'movie', name: 'Movie night' }), list({ type: 'gift', name: 'Flat' })];
  const find = (over: Partial<Props> = {}) => {
    const onFindFollow = vi.fn();
    setup({ lists, shared: new Set([jobs.id]), onFindFollow, ...over });
    return onFindFollow;
  };
  const chip = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
  const ask = () => screen.getByRole('button', { name: 'Find lists to follow, Recipes, movies, wish lists…' });

  it.each([
    ['Recipes', 'recipe', 'Find recipe lists to follow, Weeknight dinners, lunchboxes…'],
    ['Movies', 'movie', 'Find movie lists to follow, Ghibli, Christmas, Oscar winners…'],
    ['Wishes', 'gift', 'Find wish lists to follow, First flat, new baby, camping…'],
  ])('FR-002, SC-002: filtered on %s, the row names the kind and opens it at once', (filter, kind, name) => {
    const onFindFollow = find();
    chip(filter);
    fireEvent.click(screen.getByRole('link', { name }));
    expect(onFindFollow.mock.calls).toEqual([[kind, 'lists_row']]);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('FR-001: on All and Shared it asks; a pick closes the question and opens that kind', async () => {
    const onFindFollow = find();
    for (const filter of ['All', 'Shared']) {
      chip(filter);
      fireEvent.click(ask());
      const question = within(screen.getByRole('dialog', { name: 'What are you looking for?' }));
      for (const [name, hint] of [['Recipes', 'Weeknight dinners, lunchboxes'], ['Movies & series', 'Ghibli, Christmas, Oscar winners'], ['Wish lists', 'First flat, new baby, camping']]) {
        expect(question.getByText(name ?? '')).toBeTruthy();
        expect(question.getByText(hint ?? '')).toBeTruthy();
      }
      if (filter === 'All') await expectAccessible();
      fireEvent.click(question.getByText('Movies & series'));
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(onFindFollow).toHaveBeenLastCalledWith('movie', 'question');
    }
    expect(onFindFollow).toHaveBeenCalledTimes(2);
  });

  it('SC-005: focus enters the question and goes back to the row; closing opens nothing', async () => {
    const onFindFollow = find();
    fireEvent.click(ask());
    const dialog = screen.getByRole('dialog', { name: 'What are you looking for?' });
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(ask()));
    expect(onFindFollow).not.toHaveBeenCalled();
  });

  it('FR-001: from 600 the question is a popover from the row, its button open meanwhile', async () => {
    dims.width = 768;
    find();
    expect(ask().getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(ask());
    const popover = await screen.findByTestId('sheet-popover');
    expect(within(popover).getByText('What are you looking for?')).toBeTruthy();
    expect(document.querySelector('[aria-expanded="true"]')?.getAttribute('aria-label')).toMatch(/^Find lists to follow/);
  });

  it('FR-003: no row on Notes', () => {
    find();
    chip('Notes');
    expect(screen.queryByText(/lists to follow$/)).toBeNull();
  });

  it('FR-002: a filter that no longer applies counts as All', () => {
    const props = { groceries: { toBuy: 7, names: [], shopper: null }, pins: [], members: [gabriel], me: gabriel.user_id, tracker: fakeTracker(), onOpen: vi.fn(), onNew: vi.fn(), onPin: vi.fn(), onShare: vi.fn(), onSettings: vi.fn(), onDelete: vi.fn(), now, onFindFollow: vi.fn() } satisfies Partial<Props>;
    const { rerender } = render(<ListsScreen {...props} lists={lists} />);
    chip('Movies');
    expect(screen.getByText('Find movie lists to follow')).toBeTruthy();
    rerender(<ListsScreen {...props} lists={lists.map((x) => (x.type === 'movie' ? { ...x, type: 'classic' as const } : x))} />);
    expect(ask()).toBeTruthy();
  });
});
