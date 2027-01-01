import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { deleteList, loadGiftNames, loadJoinedLists, loadListPins, loadLists, loadTitleNames, loadTitleWatches, setListPin, type JoinedList, type StoredList } from '@cocon/data';
import { router, type Href } from 'expo-router';
import { GROCERIES_LIST_KEY, titleKey, type PublicListType, type Tracker } from '@cocon/schemas';
import { Dialog, type LayoutTier } from '@cocon/ui';
import { combineRows, groceryListKey, loadGroceryList, shopper, toBuyCount } from '../../lib/groceries';
import { groceryShareKey, loadGroceryShare } from '../../lib/grocery-share';
import { loadSharedListIds, sharedListIdsKey } from '../../lib/list-share';
import { giftNamesKey } from '../../lib/gifts';
import { joinedListsKey } from '../../lib/joined-lists';
import { titleNamesKey, titleWatchesKey } from '../../lib/movies';
import { listPinsKey, listsKey, markListOpened, type GroceriesSummary, type ListEntry } from '../../lib/lists';
import { openGroceries } from '../../lib/open-groceries';
import { useSession } from '../../lib/session';
import { useToast } from '../../lib/toast';
import { useClock } from '../../lib/use-clock';
import { strings } from '../../strings';
import type { ListsScreenProps } from './ListsScreen';
import { usePublicFollowers } from './use-public';
import { useFamilyRecipes, useRecipeListChoices } from './use-recipe-lists';

const l = strings.lists;

/** The signed-in member's row id, for their pins and hint. */
export function useMyMemberId(): string | null {
  const { state } = useSession();
  if (state.status !== 'ready') return null;
  return state.members.find((m) => m.user_id === state.userId)?.id ?? state.me.id;
}

/**
 * What the Lists tab and the Lists column beside a list show (spec 105 FR-004, FR-015): the lists,
 * this member's pins and Groceries' count, each from the same query as its own screen, so they agree
 * and follow live changes.
 */
export function useListsData(): Pick<ListsScreenProps, 'lists' | 'groceries' | 'pins' | 'members' | 'me' | 'tracker' | 'failed' | 'onRetry' | 'onPin' | 'shared' | 'gifts' | 'titles' | 'recipes' | 'watched' | 'followers' | 'joined' | 'onOpenJoined' | 'onFindFollow'> {
  const { state, client, tracker } = useSession();
  const queryClient = useQueryClient();
  const toast = useToast();
  const familyId = state.status === 'ready' ? state.family.id : null;
  const memberId = useMyMemberId();
  const enabled = familyId !== null;
  const me = state.status === 'ready' ? state.userId : '';
  const members = useMemo(() => (state.status === 'ready' ? state.members : []), [state]);
  const lists = useQuery({ queryKey: listsKey(familyId ?? ''), queryFn: () => loadLists(client), enabled });
  const pins = useQuery({ queryKey: listPinsKey(familyId ?? ''), queryFn: () => loadListPins(client), enabled });
  const grocery = useQuery({ queryKey: groceryListKey(familyId ?? ''), queryFn: () => loadGroceryList(client), enabled });
  // Spec 106: which lists have a live link, Groceries included, for the "Shared" chip.
  const sharedLists = useQuery({ queryKey: sharedListIdsKey(familyId ?? ''), queryFn: () => loadSharedListIds(client), enabled });
  const groceryShare = useQuery({ queryKey: groceryShareKey(familyId ?? ''), queryFn: () => loadGroceryShare(client), enabled });
  const shared = useMemo(() => {
    // Array.isArray: a cache saved by an earlier version holds `{}` here (a Set saved as JSON).
    const keys = new Set(Array.isArray(sharedLists.data) ? sharedLists.data : []);
    if (groceryShare.data) keys.add(GROCERIES_LIST_KEY);
    return keys;
  }, [sharedLists.data, groceryShare.data]);
  // Spec 107: gift names, for a gift list's "8 ideas" and the search.
  const hasGiftLists = (lists.data ?? []).some((x) => x.type === 'gift');
  const giftNames = useQuery({ queryKey: giftNamesKey(familyId ?? ''), queryFn: () => loadGiftNames(client), enabled: enabled && hasGiftLists });
  const gifts = useMemo(() => {
    if (!giftNames.data) return undefined;
    const byList = new Map<string, string[]>();
    for (const g of giftNames.data) byList.set(g.list_id, [...(byList.get(g.list_id) ?? []), g.name]);
    return byList;
  }, [giftNames.data]);
  // Spec 109 FR-010: a movie list's "12 titles" and its search over titles, cast and directors.
  const hasMovieLists = (lists.data ?? []).some((x) => x.type === 'movie');
  const titleNames = useQuery({ queryKey: titleNamesKey(familyId ?? ''), queryFn: () => loadTitleNames(client), enabled: enabled && hasMovieLists });
  const titles = useMemo(() => {
    if (!titleNames.data) return undefined;
    const byList = new Map<string, string[]>();
    for (const t of titleNames.data) {
      const line = [t.title, t.top_cast.join(', '), t.director].filter(Boolean).join(strings.lists.join);
      byList.set(t.list_id, [...(byList.get(t.list_id) ?? []), line]);
    }
    return byList;
  }, [titleNames.data]);
  // Spec 114 FR-011: a recipe list's "14 recipes" and its search over their names.
  const recipeLists = useRecipeListChoices();
  const { recipes: familyRecipes } = useFamilyRecipes((lists.data ?? []).some((x) => x.type === 'recipe'));
  const recipes = useMemo(() => {
    if (!recipeLists?.length || !familyRecipes) return undefined;
    const names = new Map(familyRecipes.map((r) => [r.id, r.name]));
    return new Map(recipeLists.map((c) => [c.id, [...c.recipeIds].flatMap((id) => names.get(id) ?? [])]));
  }, [recipeLists, familyRecipes]);
  // Spec 112: a followed list's "1 watched" and a public one's "12 families follow".
  const followsAny = (lists.data ?? []).some((x) => x.type === 'movie' && x.follows_source !== null);
  const watches = useQuery({ queryKey: titleWatchesKey(familyId ?? ''), queryFn: () => loadTitleWatches(client), enabled: enabled && followsAny });
  const watched = useMemo(() => {
    if (!watches.data || !titleNames.data) return undefined;
    const seen = new Set(watches.data.map(titleKey));
    const byList = new Map<string, number>();
    for (const t of titleNames.data) if (seen.has(titleKey(t))) byList.set(t.list_id, (byList.get(t.list_id) ?? 0) + 1);
    return byList;
  }, [watches.data, titleNames.data]);
  const publicFollowers = usePublicFollowers((lists.data ?? []).some((x) => x.public));
  const followers = useMemo(() => (publicFollowers ? Object.fromEntries(Object.entries(publicFollowers).map(([key, f]) => [key, f.follows])) : undefined), [publicFollowers]);
  const joined = useJoinedLists();
  const now = useClock();
  const groceries = useMemo<GroceriesSummary>(() => {
    const items = grocery.data;
    if (!items) return { toBuy: undefined, names: [], shopper: null };
    return { toBuy: toBuyCount(combineRows(items)), names: items.map((i) => i.name), shopper: shopper(items, me, members, now) };
  }, [grocery.data, me, members, now]);

  return {
    lists: lists.data,
    groceries,
    shared,
    gifts,
    titles,
    recipes,
    watched,
    followers,
    joined: joined.data,
    onOpenJoined: (list: JoinedList, from: 'tab' | 'search') => openJoinedList(list, from, tracker),
    // Spec 119: one kind's page. Pushed, so the Lists tab keeps its filter.
    onFindFollow: (kind: PublicListType, from: 'lists_row' | 'question') => router.push(`/lists/follow?kind=${kind}&from=${from}` as Href),
    pins: pins.data ?? [],
    members,
    me,
    tracker,
    failed: lists.isError,
    onRetry: () => void lists.refetch(),
    onPin: (entry: ListEntry, pinned: boolean) => {
      if (!familyId || !memberId) return;
      tracker.track(pinned ? 'list_pinned' : 'list_unpinned', { type: entry.kind });
      void setListPin(client, familyId, memberId, entry.key, pinned)
        .catch(() => toast.show({ text: l.menu.pinFailed, tone: 'warn' }))
        .finally(() => void queryClient.invalidateQueries({ queryKey: listPinsKey(familyId) }));
    },
  };
}

/**
 * FR-009: Delete list asks first, then "List deleted · Undo" for 5 s (decision C13); it waits in
 * Recently deleted for 30 days. `onDeleted`: the list page goes back to Lists.
 */
export function useDeleteList(onDeleted?: (list: Pick<StoredList, 'id'>) => void) {
  const { state, client, tracker } = useSession();
  const queryClient = useQueryClient();
  const toast = useToast();
  const familyId = state.status === 'ready' ? state.family.id : '';
  const [asking, setAsking] = useState<Pick<StoredList, 'id' | 'name' | 'type'> | null>(null);
  const refresh = () => queryClient.invalidateQueries({ queryKey: listsKey(familyId) });

  const confirm = async () => {
    const list = asking;
    setAsking(null);
    if (!list) return;
    try {
      await deleteList(client, list.id);
    } catch {
      toast.show({ text: l.deleteFailed, tone: 'warn' });
      return;
    }
    tracker.track('list_deleted', { type: list.type });
    onDeleted?.(list);
    void refresh();
    toast.show({
      text: l.deleted,
      undoFailed: l.undoFailed,
      onUndo: async () => {
        await deleteList(client, list.id, false);
        tracker.track('list_restored', { type: list.type });
        await refresh();
      },
    });
  };

  const dialog = (
    <Dialog
      visible={asking !== null}
      title={l.deleteTitle(asking?.name ?? '')}
      body={l.deleteBody}
      emphasis={strings.recentlyDeleted.title}
      confirmLabel={l.deleteConfirm}
      onConfirm={() => void confirm()}
      cancelLabel={l.cancel}
      onCancel={() => setAsking(null)}
    />
  );
  return { ask: setAsking, dialog };
}

/** Spec 120: the lists other cocons share that the family added, as far as their links still work. */
export function useJoinedLists(enabled = true) {
  const { state, client } = useSession();
  const familyId = state.status === 'ready' ? state.family.id : null;
  return useQuery({ queryKey: joinedListsKey(familyId ?? ''), queryFn: () => loadJoinedLists(client), enabled: enabled && familyId !== null });
}

/** Opens one of them, from the Lists tab or its search. */
export function openJoinedList(list: Pick<JoinedList, 'id' | 'type'>, from: 'tab' | 'search', tracker: Tracker) {
  tracker.track('list_opened', { type: list.type, from });
  markListOpened(list.id);
  router.push(`/lists/joined/${list.id}` as Href);
}

/** Spec 106: a list's share sheet, the grocery list's own for Groceries (spec 072). */
export function shareHref(entry: Pick<ListEntry, 'key' | 'kind'>): Href {
  return (entry.kind === 'groceries' ? '/groceries/share' : `/lists/${entry.key}/share`) as Href;
}

/** Opens a list from the Lists tab, the search, Home or More recipes, and says so (`list_opened`). */
export function openList(entry: Pick<ListEntry, 'key' | 'kind'>, tier: LayoutTier, from: 'tab' | 'search' | 'home' | 'recipes', tracker: Tracker) {
  tracker.track('list_opened', { type: entry.kind, from });
  markListOpened(entry.key);
  // Below 960 Groceries is its own screen; from 960 it opens beside the Lists column (FR-003, FR-015).
  if (entry.kind === 'groceries' && tier !== 'expanded') openGroceries(tier);
  else router.push(`/lists/${entry.key}` as Href);
}
