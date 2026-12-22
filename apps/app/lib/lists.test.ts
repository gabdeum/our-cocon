// Spec 105: the Lists tab's model: detail lines (FR-004), pins with Groceries pinned by default
// (FR-002), chips (FR-005) and search inside lists (FR-005, SC-003).
import { describe, expect, it } from 'vitest';
import type { StoredList } from '@cocon/data';
import { alex, gabriel, notFollowed } from '../test/fakes';
import { arrangeLists, editedLine, isPinned, listDetail, listFilters, type GroceriesSummary } from './lists';

const now = Date.parse('2026-12-16T12:00:00Z');
const hoursAgo = (h: number) => new Date(now - h * 3_600_000).toISOString();

function list(over: Partial<StoredList> = {}): StoredList {
  return {
    id: '00000000-0000-4000-8000-000000000001',
    type: 'classic',
    name: 'Weekend jobs',
    visibility: 'family',
    body: '',
    settings: {},
    edited_by: alex.user_id,
    edited_at: hoursAgo(2),
    edited_via_link: false,
    ...notFollowed,
    created_by: gabriel.user_id,
    created_at: hoursAgo(48),
    source: 'app',
    ...over,
  };
}

const jobs = list({ body: 'Plan for Saturday.\n\n- [x] Clear the gutters\n- [ ] Fix the tap washer\n- [ ] Pump the tyres' });
const packing = list({ id: '00000000-0000-4000-8000-000000000002', name: 'Packing for Brittany', body: 'Sun cream, the Pugh book' });
const mine = list({ id: '00000000-0000-4000-8000-000000000003', name: 'Birthday ideas', visibility: 'private', edited_by: gabriel.user_id });
const groceries: GroceriesSummary = { toBuy: 7, names: ['Milk', 'Tap washer'], shopper: 'Eva' };
const members = [gabriel, alex];
const opts = { query: '', filter: 'all' as const, members, me: gabriel.user_id, now };

describe('Lists tab model (spec 105)', () => {
  it('FR-004: checkbox progress, else who edited it last; "only you" on an Only me list', () => {
    expect(listDetail(jobs, members, gabriel.user_id, now)).toBe('1 of 3 done');
    expect(listDetail(packing, members, gabriel.user_id, now)).toBe('Edited by Alex · 2 h ago');
    expect(listDetail(mine, members, gabriel.user_id, now)).toBe('Edited by you · 2 h ago · only you');
    expect(editedLine({ edited_by: 'u-gone', edited_at: hoursAgo(2) }, members, gabriel.user_id, now)).toBe('Edited 2 h ago');
  });

  it('FR-002: Groceries is pinned until unpinned; pinned lists show in the order they were pinned', () => {
    expect(isPinned([], 'groceries')).toBe(true);
    expect(isPinned([{ list_key: 'groceries', pinned_at: null }], 'groceries')).toBe(false);
    expect(isPinned([], jobs.id)).toBe(false);

    const pins = [
      { list_key: packing.id, pinned_at: hoursAgo(1) },
      { list_key: jobs.id, pinned_at: hoursAgo(5) },
    ];
    const { sections } = arrangeLists([jobs, packing, mine], groceries, pins, opts);
    expect(sections.map((s) => [s.title, s.entries.map((e) => e.name)])).toEqual([
      ['Pinned', ['Groceries', 'Weekend jobs', 'Packing for Brittany']],
      ['All lists', ['Birthday ideas']],
    ]);
    expect(sections[0]?.entries[0]?.sub).toBe('7 items to buy · Eva is shopping');
  });

  it('FR-004: no headings when nothing is pinned', () => {
    const { sections } = arrangeLists([jobs], groceries, [{ list_key: 'groceries', pinned_at: null }], opts);
    expect(sections).toEqual([{ title: '', entries: expect.any(Array) }]);
  });

  it('SC-003: a word only inside a list finds it, highlighted, with the count of lists and items', () => {
    const r = arrangeLists([jobs, packing, mine], groceries, [], { ...opts, query: 'tap washer' });
    expect(r.count).toEqual({ lists: 2, items: 2 });
    expect(r.sections[0]?.entries.map((e) => e.name)).toEqual(['Groceries', 'Weekend jobs']);
    const hit = r.sections[0]?.entries[1]?.hits[0];
    expect(hit).toEqual({ pre: 'Fix the ', hit: 'tap washer', post: '' });
  });

  it('FR-005: search ignores case and accents; nothing found is an empty result', () => {
    expect(arrangeLists([packing], groceries, [], { ...opts, query: 'PÚGH' }).count).toEqual({ lists: 1, items: 1 });
    expect(arrangeLists([packing], groceries, [], { ...opts, query: 'zebra' })).toEqual({ sections: [], count: { lists: 0, items: 0 } });
  });

  it('FR-005: a type chip only when the family has one; the chip filters', () => {
    expect(listFilters([jobs])).toEqual(['all', 'classic']);
    expect(listFilters([jobs], new Set([jobs.id]))).toEqual(['all', 'classic', 'shared']);
    const r = arrangeLists([jobs], groceries, [], { ...opts, filter: 'classic' });
    expect(r.sections.flatMap((s) => s.entries.map((e) => e.name))).toEqual(['Weekend jobs']);
  });
});

describe('Gift lists on the Lists tab (spec 107)', () => {
  const birthday = list({ id: '00000000-0000-4000-8000-000000000009', type: 'gift', name: 'Léa’s 7th birthday', settings: { event_date: '2027-01-10' } });
  const gifts = new Map([[birthday.id, ['LEGO Friends school', 'Roller skates']]]);

  it('the date and the number of ideas, once the gifts are known', () => {
    expect(listDetail(birthday, members, gabriel.user_id, now, ['a', 'b'])).toBe('Sun, Jan 10 · 2 ideas');
    expect(listDetail({ ...birthday, settings: {} }, members, gabriel.user_id, now, ['a'])).toBe('1 idea');
    expect(listDetail(birthday, members, gabriel.user_id, now)).toBe('Edited by Alex · 2 h ago');
  });

  it('search finds a gift by its name', () => {
    const r = arrangeLists([birthday, packing], groceries, [], { ...opts, query: 'skates', gifts });
    expect(r.count).toEqual({ lists: 1, items: 1 });
    expect(r.sections[0]?.entries.map((e) => e.name)).toEqual(['Léa’s 7th birthday']);
    expect(r.sections[0]?.entries[0]?.hits[0]).toEqual({ pre: 'Roller ', hit: 'skates', post: '' });
  });
});

describe('Movie lists on the Lists tab (spec 109 FR-010)', () => {
  const night = list({ id: '00000000-0000-4000-8000-000000000010', type: 'movie', name: 'Movie night' });
  const titles = new Map([[night.id, ['Oppenheimer · Cillian Murphy, Florence Pugh · Christopher Nolan', 'The Bear · Jeremy Allen White']]]);

  it('the number of titles, once they are known', () => {
    expect(listDetail(night, members, gabriel.user_id, now, undefined, 2)).toBe('2 titles');
    expect(listDetail(night, members, gabriel.user_id, now, undefined, 1)).toBe('1 title');
  });

  it('search finds a title, an actor or a director', () => {
    for (const query of ['oppenheimer', 'cillian', 'nolan']) {
      const r = arrangeLists([night], groceries, [], { ...opts, query, titles });
      expect(r.sections[0]?.entries.map((e) => e.name)).toEqual(['Movie night']);
    }
  });
});
