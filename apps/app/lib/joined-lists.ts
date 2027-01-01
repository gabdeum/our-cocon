import type { JoinedList } from '@cocon/data';
import { normalizeText, type ListFilter } from '@cocon/schemas';
import { strings } from '../strings';

const l = strings.lists;

// Spec 120: lists other cocons share, added to this one. Keys start with the table's name, so the
// family's live messages refetch them (lib/sync.tsx).
export const joinedListsKey = (familyId: string) => ['joined_lists', familyId] as const;

/** "Shared by Eva · 12 recipes". */
export function joinedDetail(list: Pick<JoinedList, 'type' | 'shared_by' | 'items'>): string {
  const items = list.items === null ? null : list.type === 'recipe' ? l.recipes.count(list.items) : list.type === 'movie' ? l.titles(list.items) : l.gifts.ideas(list.items);
  return [strings.sharedList.sharedBy(list.shared_by.filter(Boolean)), items].filter(Boolean).join(l.join);
}

/** The joined lists the Lists tab shows with its chip and its search (names only: what's in them isn't kept here). */
export function shownJoined(lists: readonly JoinedList[], filter: ListFilter, query: string): JoinedList[] {
  return lists.filter((j) => (filter === 'all' || filter === 'shared' || j.type === filter) && normalizeText(j.name).includes(normalizeText(query.trim())));
}

/** The ones a recipe of ours can go on, or come off: recipe lists whose link lets people edit, and any it's on. */
export const joinedRecipeLists = (lists: readonly JoinedList[] | undefined, recipeId: string): JoinedList[] =>
  (lists ?? []).filter((j) => j.type === 'recipe' && (j.access === 'edit' || j.ours.includes(recipeId)));
