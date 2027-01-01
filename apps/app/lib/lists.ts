import { checklistCounts, giftListSettings, GROCERIES_LIST_KEY, searchList, type ListFilter, type ListKind, type ListSearchHit } from '@cocon/schemas';
import { dateLabel } from '@cocon/calendar';
import type { ListPin, StoredList } from '@cocon/data';
import { strings } from '../strings';
import type { Member } from './session';

const l = strings.lists;

// Spec 105: the Lists tab's model. Query keys start with `lists`, so a live change to a list (the
// `lists` table, lib/sync.tsx) refetches the tab, the list page and the pins.

export const listsKey = (familyId: string) => ['lists', familyId] as const;
export const listKey = (familyId: string, id: string) => ['lists', familyId, 'one', id] as const;
export const listPinsKey = (familyId: string) => ['lists', familyId, 'pins'] as const;
export const listHintKey = (familyId: string) => ['lists', familyId, 'edit-hint'] as const;
/** Spec 118: this member's own switch for a followed list. */
export const listNewsKey = (familyId: string, id: string) => ['lists', familyId, 'news', id] as const;
export const deletedListsKey = (familyId: string) => ['lists', familyId, 'deleted'] as const;

/**
 * `list_opened` (spec 105): in-app opens (tab, search, Home, the Lists column, New list) are sent
 * where they happen and marked here, so the list page sends `from: 'link'` only for what's left: a
 * notification or a link from outside.
 */
let openedInApp: string | null = null;
export function markListOpened(key: string) {
  openedInApp = key;
}
export function takeListOpened(key: string): boolean {
  const mine = openedInApp === key;
  openedInApp = null;
  return mine;
}

/** From this many lists (Groceries counts) the tab shows search and chips (FR-005, as Recipes). */
export const SEARCH_FROM = 6;

/** What the Lists tab needs to know about Groceries (spec 020): items left, and who's shopping. */
export interface GroceriesSummary {
  /** Undefined while the grocery list loads. */
  toBuy: number | undefined;
  /** Every item's name, for search. */
  names: readonly string[];
  /** "Eva is shopping" (lib/groceries.ts › shopper). */
  shopper: string | null;
}

/** One row of the Lists tab: Groceries or a list. */
export interface ListEntry {
  key: string;
  kind: ListKind;
  name: string;
  /** The detail line under the name. */
  sub: string;
  list: StoredList | null;
  pinned: boolean;
  /** Search: up to two matched lines, and how many more. */
  hits: ListSearchHit[];
  more: number;
}

export const minutesSince = (iso: string, now: number) => Math.max(0, Math.floor((now - Date.parse(iso)) / 60000));

/**
 * Whether a list has Share (specs 106, 112, 115): ours, and the family's. One made public while it was
 * Only me (112) keeps it, so it can be made private (NC-29).
 */
export const isShareable = (list: Pick<StoredList, 'visibility' | 'follows_source' | 'public'>) => !list.follows_source && (list.visibility === 'family' || list.public);

/**
 * FR-004: "3 of 7 done", else "Edited by Eva · 2 h ago"; a gift list (spec 107): "Sun, Jan 10 · 8
 * ideas" once its gifts are known; a movie list (spec 109): "12 titles" once they are, a recipe list (spec 114) "14 recipes". "only you" on
 * an Only me list. Spec 112: "Following · 36 titles · 1 watched", "Public · 24 titles · 12 families
 * follow"; every kind since spec 115.
 */
export function listDetail(
  list: StoredList,
  members: readonly Pick<Member, 'user_id' | 'display_name'>[],
  me: string,
  now: number,
  gifts?: readonly string[],
  titles?: number,
  /** Spec 112: a followed list's titles the family has watched; a public list's followers. */
  more: { watched?: number; followers?: number; recipes?: number } = {},
): string {
  const parts: string[] = [];
  const { total, checked } = checklistCounts(list.body);
  if (list.follows_source) parts.push(l.follow.following);
  else if (list.public) parts.push(l.follow.public);
  if (list.type === 'classic' && total > 0) parts.push(l.progress(checked, total));
  else if (list.type === 'gift' && gifts) {
    const date = giftListSettings(list.settings).event_date;
    if (date) parts.push(dateLabel(date));
    parts.push(l.gifts.ideas(gifts.length));
  } else if (list.type === 'movie' && titles !== undefined) {
    parts.push(l.titles(titles));
    if (list.follows_source && more.watched !== undefined) parts.push(l.follow.watched(more.watched));
  } else if (list.type === 'recipe') {
    // Until they're known, nothing: a recipe list has no "Edited by" line.
    if (more.recipes !== undefined) parts.push(l.recipes.count(more.recipes));
  } else parts.push(editedLine(list, members, me, now));
  if (list.public && more.followers) parts.push(l.follow.familiesFollow(more.followers));
  if (list.visibility === 'private') parts.push(l.onlyYou);
  return parts.join(l.join);
}

/** "Public · 6 families follow", under the name of a public list of ours (spec 115); null for the others. */
export function publicLine(list: Pick<StoredList, 'public' | 'follows_source'>, followers: number | undefined): string | null {
  if (!list.public || list.follows_source) return null;
  return [l.follow.public, followers ? l.follow.familiesFollow(followers) : null].filter(Boolean).join(l.join);
}

/**
 * "Edited by Eva · 2 h ago" ("Edited 2 h ago" when that person has left), or "Changed via the
 * shared link · 2 min ago" after a guest's change (specs 106, 117). The page's line too.
 */
export function editedLine(list: Pick<StoredList, 'edited_by' | 'edited_at'> & { edited_via_link?: boolean }, members: readonly Pick<Member, 'user_id' | 'display_name'>[], me: string, now: number): string {
  const ago = strings.time.ago(minutesSince(list.edited_at, now));
  if (list.edited_via_link) return l.changedViaLink(ago);
  if (list.edited_by === me) return l.editedByYou(ago);
  const name = members.find((m) => m.user_id === list.edited_by)?.display_name;
  return name ? l.editedBy(name, ago) : l.edited(ago);
}

export function groceriesDetail(g: GroceriesSummary): string {
  if (g.toBuy === undefined) return '';
  return [l.groceriesToBuy(g.toBuy), g.shopper ? l.shopping(g.shopper) : ''].filter(Boolean).join(l.join);
}

/** Whether a key is pinned: Groceries is, until the member unpins it (FR-002). */
export function isPinned(pins: readonly ListPin[], key: string): boolean {
  const pin = pins.find((p) => p.list_key === key);
  return pin ? pin.pinned_at !== null : key === GROCERIES_LIST_KEY;
}

/** The pinned keys in the order they were pinned; Groceries' default pin comes first. */
function pinOrder(pins: readonly ListPin[], key: string): number {
  const pin = pins.find((p) => p.list_key === key);
  return pin?.pinned_at ? Date.parse(pin.pinned_at) : Number.NEGATIVE_INFINITY;
}

export interface ListSections {
  /** Headings show only when something is pinned (FR-004); search results have none. */
  sections: { title: string; entries: ListEntry[] }[];
  /** Search: how many lists and items matched. */
  count: { lists: number; items: number } | null;
}

/**
 * The Lists tab (FR-004, FR-005): Groceries and the lists, filtered by the chip and the search,
 * then Pinned / All lists. A search matches names and what's inside, two lines shown per list.
 */
export function arrangeLists(
  lists: readonly StoredList[],
  groceries: GroceriesSummary,
  pins: readonly ListPin[],
  opts: {
    query: string;
    filter: ListFilter;
    members: readonly Pick<Member, 'user_id' | 'display_name'>[];
    me: string;
    now: number;
    shared?: ReadonlySet<string>;
    /** Spec 107: each gift list's gift names, by list id (its detail and its search). */
    gifts?: ReadonlyMap<string, readonly string[]>;
    /** Spec 109 FR-010: each movie list's titles, one line each with the cast and director, by list id. */
    titles?: ReadonlyMap<string, readonly string[]>;
    /** Spec 114 FR-011: each recipe list's recipe names, by list id (its count and its search). */
    recipes?: ReadonlyMap<string, readonly string[]>;
    /** Spec 112: how many of each followed list's titles are watched; how many families follow each public one. */
    watched?: ReadonlyMap<string, number>;
    followers?: Readonly<Record<string, number>>;
  },
): ListSections {
  const all: (Omit<ListEntry, 'hits' | 'more'> & { lines: readonly string[] })[] = [
    { key: GROCERIES_LIST_KEY, kind: 'groceries', name: l.groceries, sub: groceriesDetail(groceries), list: null, pinned: isPinned(pins, GROCERIES_LIST_KEY), lines: groceries.names },
    ...lists.map((list) => ({
      key: list.id,
      kind: list.type,
      name: list.name,
      sub: listDetail(
        list,
        opts.members,
        opts.me,
        opts.now,
        opts.gifts?.get(list.id) ?? (opts.gifts && list.type === 'gift' ? [] : undefined),
        opts.titles ? (opts.titles.get(list.id)?.length ?? 0) : undefined,
        { watched: opts.watched ? (opts.watched.get(list.id) ?? 0) : undefined, followers: opts.followers?.[list.id], recipes: opts.recipes ? (opts.recipes.get(list.id)?.length ?? 0) : undefined },
      ),
      list,
      pinned: isPinned(pins, list.id),
      lines: list.type === 'gift' ? (opts.gifts?.get(list.id) ?? []) : list.type === 'movie' ? (opts.titles?.get(list.id) ?? []) : list.type === 'recipe' ? (opts.recipes?.get(list.id) ?? []) : list.body.split(/\r?\n/),
    })),
  ];
  const kept = all.filter((e) =>
    opts.filter === 'all' ? true : opts.filter === 'shared' ? (opts.shared?.has(e.key) ?? false) : e.kind === opts.filter,
  );
  const query = opts.query.trim();
  if (query) {
    let items = 0;
    const found = kept.flatMap((e) => {
      const r = searchList(e.name, e.lines, query);
      items += r.count;
      return r.name || r.count > 0 ? [{ ...e, hits: r.hits, more: Math.max(0, r.count - r.hits.length) }] : [];
    });
    return { sections: found.length ? [{ title: '', entries: found }] : [], count: { lists: found.length, items } };
  }
  const entries = kept.map((e) => ({ ...e, hits: [], more: 0 }));
  const pinned = entries.filter((e) => e.pinned).sort((a, b) => pinOrder(pins, a.key) - pinOrder(pins, b.key));
  const rest = entries.filter((e) => !e.pinned);
  const sections: ListSections['sections'] = [];
  if (pinned.length) sections.push({ title: l.pinned, entries: pinned });
  if (rest.length) sections.push({ title: pinned.length ? l.allLists : '', entries: rest });
  return { sections, count: null };
}

/** The chips worth showing (FR-005): a type's only when the family has one; Shared only with a link, or with a list others share (spec 120). */
export function listFilters(lists: readonly Pick<StoredList, 'type'>[], shared: ReadonlySet<string> = new Set(), joined: readonly Pick<StoredList, 'type'>[] = []): ListFilter[] {
  const types = new Set([...lists, ...joined].map((x) => x.type));
  return (['all', 'classic', 'gift', 'movie', 'recipe', 'shared'] as const).filter((f) =>
    f === 'all' ? true : f === 'shared' ? shared.size > 0 || joined.length > 0 : types.has(f),
  );
}
