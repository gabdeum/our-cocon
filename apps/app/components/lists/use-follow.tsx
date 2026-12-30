import { useEffect, useEffectEvent, useMemo, useState } from 'react';
import { randomUUID } from 'expo-crypto';
import { router, type Href } from 'expo-router';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { GiftThumb } from '@cocon/ui';
import { giftListSettings, SavedPublicRecipe, SYNC_AFTER_HOURS, SyncResult, TitleDetails, titleKey, type ListSource, type PublicGiftRow } from '@cocon/schemas';
import { addTitle, createGift, deleteGift, deleteList, hideMaker, loadGiftNames, loadHiddenMakers, loadListNews, loadLists, loadTitleNames, loadTitleWatches, removeTitle, setListNews, showMakers, takeFollowEnded, type StoredList } from '@cocon/data';
import { giftNamesKey, giftPrice, newGiftPhotoPath, uploadGiftPhoto } from '../../lib/gifts';
import { askSources, carryItem, hiddenMakersKey } from '../../lib/list-sources';
import { listNewsKey, listsKey } from '../../lib/lists';
import { titleLanguage, titleNamesKey, titleWatchesKey } from '../../lib/movies';
import { useNotifications } from '../../lib/notifications-context';
import { useOnline } from '../../lib/online';
import { fullPhotoUrl } from '../../lib/recipe-photo';
import { downloadPhoto, isJpeg } from '../../lib/save-shared';
import { useSession } from '../../lib/session';
import type { Client } from '../../lib/supabase';
import { useToast } from '../../lib/toast';
import { strings } from '../../strings';
import { shopLabel } from '../shared/GiftGiveSheet';
import { AddToListSheet } from './AddToListSheet';
import { Poster } from './MovieList';

const f = strings.lists.follow;

/** The family's lists, their titles and watches, from the Lists tab's own queries (spec 112 FR-005). */
export function useOurTitles() {
  const { state, client } = useSession();
  const familyId = state.status === 'ready' ? state.family.id : '';
  const enabled = familyId !== '';
  const lists = useQuery({ queryKey: listsKey(familyId), queryFn: () => loadLists(client), enabled });
  const names = useQuery({ queryKey: titleNamesKey(familyId), queryFn: () => loadTitleNames(client), enabled });
  const watches = useQuery({ queryKey: titleWatchesKey(familyId), queryFn: () => loadTitleWatches(client), enabled });
  return { lists: lists.data, names: names.data, watches: watches.data };
}

/** A stored title is one too: only what a title keeps goes to the database. */
type Addable = Pick<TitleDetails, keyof TitleDetails>;
const detailsOf = (t: Addable): TitleDetails => TitleDetails.parse(Object.fromEntries(Object.keys(TitleDetails.shape).map((k) => [k, t[k as keyof TitleDetails]])));

/** FR-008 Add to a list: `open(title)` shows the sheet over the screen. `source`: whose list the title comes from. */
export function useAddToList(source: ListSource) {
  const { state, client, tracker } = useSession();
  const queryClient = useQueryClient();
  const toast = useToast();
  const online = useOnline();
  const { lists, names } = useOurTitles();
  const familyId = state.status === 'ready' ? state.family.id : '';
  const [title, setTitle] = useState<TitleDetails | null>(null);
  // Added from this sheet: what "Added" takes off again, before the titles are read again.
  const [added, setAdded] = useState<ReadonlyMap<string, string>>(new Map());
  const own = useMemo(() => (lists ?? []).filter((l) => l.type === 'movie' && !l.follows_source), [lists]);
  const counts = useMemo(() => {
    const by = new Map<string, number>();
    for (const n of names ?? []) by.set(n.list_id, (by.get(n.list_id) ?? 0) + 1);
    return by;
  }, [names]);
  const has = useMemo(() => new Map((names ?? []).filter((n) => n.tmdb_id === title?.tmdb_id && n.kind === title.kind).map((n) => [n.list_id, n.id])), [names, title]);
  // As when the sheet opened: the sheet counts its own changes.
  const [opened, setOpened] = useState<{ counts: ReadonlyMap<string, number>; has: ReadonlySet<string> } | null>(null);

  const change = async (list: StoredList, add: boolean): Promise<boolean> => {
    if (!title) return false;
    try {
      if (add) {
        const id = await addTitle(client, list.id, title);
        setAdded((m) => new Map(m).set(list.id, id));
        tracker.track('follow_title_added', { source });
      } else {
        const id = added.get(list.id) ?? has.get(list.id);
        if (!id) return false;
        await removeTitle(client, id);
      }
    } catch {
      toast.show({ text: add ? strings.lists.movies.search.addFailed : strings.lists.movies.page.removeFailed, tone: 'warn' });
      return false;
    }
    void queryClient.invalidateQueries({ queryKey: ['list_titles', familyId] });
    return true;
  };

  const sheet = title ? (
    <AddToListSheet
      key={titleKey(title)}
      title={f.addTitle(title.title)}
      lead={[title.year ? String(title.year) : null, strings.lists.movies.kind[title.kind], title.genres[0]].filter(Boolean).join(strings.lists.join)}
      leading={<Poster path={title.poster_path} title={title.title} width={40} />}
      kind="movie"
      countText={strings.lists.titles}
      hint={f.addHint}
      lists={own}
      counts={opened?.counts ?? counts}
      inLists={opened?.has ?? new Set(has.keys())}
      online={online}
      onChange={change}
      onNewList={() => {
        const add = `${title.kind}:${title.tmdb_id}`;
        setTitle(null);
        router.push(`/lists/new?type=movie&add=${add}&source=${source}` as Href);
      }}
      onClose={() => setTitle(null)}
    />
  ) : null;

  const open = (t: Addable) => {
    const next = detailsOf(t);
    setAdded(new Map());
    setOpened(names ? { counts, has: new Set(names.filter((n) => n.tmdb_id === next.tmdb_id && n.kind === next.kind).map((n) => n.list_id)) } : null);
    setTitle(next);
  };
  return { open, sheet };
}

/** What a followed or copied list brings, or takes along: read again. */
export const refreshFollowed = (queryClient: QueryClient, familyId: string) =>
  Promise.all((['lists', 'list_titles', 'recipes', 'list_recipes', 'gifts'] as const).map((table) => queryClient.invalidateQueries({ queryKey: [table, familyId] })));

/** A wish list's item in one of the family's own, its photo too (spec 115 FR-009). */
export async function addPublicItem(client: Pick<Client, 'from' | 'storage'>, familyId: string, list: Pick<StoredList, 'id' | 'settings'>, item: PublicGiftRow): Promise<string> {
  const bytes = item.photo ? await downloadPhoto(fullPhotoUrl(item.photo)) : null;
  const path = newGiftPhotoPath(familyId, list.id, randomUUID());
  const photo = bytes && isJpeg(bytes) && (await uploadGiftPhoto(client, path, bytes)) ? path : null;
  const { name, price_cents, currency, shop_url, shop_name, tags } = item;
  const saved = await createGift(client, familyId, list.id, {
    name, price_cents, currency, shop_url, shop_name, tags, photo_path: photo, note: '', most_wanted: false, chip_in: giftListSettings(list.settings).chip_in,
  });
  return saved.id;
}

/**
 * A followed list, opened (specs 112 FR-006 and 115 FR-012): it syncs if its last sync is over 6 hours
 * old. FR-011: one that isn't shared any more says so once, to the first who opens it.
 */
export function useFollowedList(list: StoredList | null | undefined) {
  const { state, client } = useSession();
  const queryClient = useQueryClient();
  const toast = useToast();
  const online = useOnline();
  const familyId = state.status === 'ready' ? state.family.id : '';
  const id = list?.id ?? '';
  const source = list?.follows_source ?? null;
  const sync = useEffectEvent(async () => {
    const age = list?.synced_at ? Date.now() - Date.parse(list.synced_at) : Infinity;
    if (!online || age < SYNC_AFTER_HOURS * 3_600_000) return;
    const r = await askSources(client, { op: 'sync', list_id: id }, SyncResult);
    if (r.ok && r.data.result !== 'fresh') await refreshFollowed(queryClient, familyId);
  });
  useEffect(() => {
    if (source) void sync();
  }, [id, source]);
  const ended = list?.follow_ended_at ?? null;
  const sayEnded = useEffectEvent(async () => {
    const name = list?.name ?? '';
    const mine = await takeFollowEnded(client, id).catch(() => false);
    if (!mine) return;
    toast.show({ text: f.ended(name) });
    await refreshFollowed(queryClient, familyId);
  });
  useEffect(() => {
    if (ended) void sayEnded();
  }, [id, ended]);
}

/** Spec 118 FR-006: "Tell me about new recipes", as FollowedListSettings shows it. */
export interface ListNews {
  on: boolean;
  /** Off for every list, in Notifications or in the iPhone's Settings: shown off, and the hint opens Notifications. */
  turnedOff: boolean;
  /** Not known yet. */
  loading: boolean;
  onChange: (on: boolean) => void;
}

/** Undefined where there are no notifications (the web), and for a list that isn't followed. */
export function useListNews(list: Pick<StoredList, 'id' | 'follows_source'> | null | undefined): ListNews | undefined {
  const { state, client, tracker } = useSession();
  const { supported, status, prefs } = useNotifications();
  const queryClient = useQueryClient();
  const toast = useToast();
  const familyId = state.status === 'ready' ? state.family.id : '';
  const id = list?.id ?? '';
  const shown = supported && familyId !== '' && Boolean(list?.follows_source);
  const key = listNewsKey(familyId, id);
  const news = useQuery({ queryKey: key, queryFn: () => loadListNews(client, id), enabled: shown });
  if (!shown) return undefined;
  const save = async (on: boolean) => {
    await queryClient.cancelQueries({ queryKey: key });
    queryClient.setQueryData(key, on);
    try {
      await setListNews(client, id, on);
      tracker.track('list_news_changed', { on });
    } catch {
      queryClient.setQueryData(key, !on);
      toast.show({ text: strings.lists.settings.saveFailed, tone: 'warn' });
    }
  };
  return { on: news.data ?? false, turnedOff: !prefs.lists_on || status === 'denied', loading: news.data === undefined, onChange: (on) => void save(on) };
}

/** FR-009: Add to… for a wish list's item, over the family's own wish lists. */
export function useAddItem() {
  const { state, client } = useSession();
  const queryClient = useQueryClient();
  const toast = useToast();
  const online = useOnline();
  const familyId = state.status === 'ready' ? state.family.id : '';
  const lists = useQuery({ queryKey: listsKey(familyId), queryFn: () => loadLists(client), enabled: familyId !== '' });
  const own = useMemo(() => (lists.data ?? []).filter((l) => l.type === 'gift' && !l.follows_source), [lists.data]);
  const names = useQuery({ queryKey: giftNamesKey(familyId), queryFn: () => loadGiftNames(client), enabled: familyId !== '' && own.length > 0 });
  const [opened, setOpened] = useState<{ item: PublicGiftRow; counts: ReadonlyMap<string, number> } | null>(null);
  // Added from this sheet: what "Added" takes off again.
  const [added, setAdded] = useState<ReadonlyMap<string, string>>(new Map());

  const open = (item: PublicGiftRow) => {
    const counts = new Map<string, number>();
    for (const g of names.data ?? []) counts.set(g.list_id, (counts.get(g.list_id) ?? 0) + 1);
    setAdded(new Map());
    setOpened({ item, counts });
  };
  const change = async (list: StoredList, add: boolean): Promise<boolean> => {
    if (!opened) return false;
    try {
      if (add) {
        const id = await addPublicItem(client, familyId, list, opened.item);
        setAdded((m) => new Map(m).set(list.id, id));
      } else {
        const id = added.get(list.id);
        if (!id) return false;
        await deleteGift(client, id);
      }
    } catch {
      toast.show({ text: strings.lists.recipes.saveFailed, tone: 'warn' });
      return false;
    }
    void queryClient.invalidateQueries({ queryKey: ['gifts', familyId] });
    return true;
  };
  const item = opened?.item;
  const sheet = item ? (
    <AddToListSheet
      key={item.id}
      title={f.addTitle(item.name)}
      lead={[giftPrice(item), item.shop_name ?? (item.shop_url ? shopLabel(item) : null)].filter(Boolean).join(strings.lists.join)}
      leading={<GiftThumb photoUri={item.photo ? fullPhotoUrl(item.photo) : undefined} />}
      kind="gift"
      countText={strings.lists.gifts.ideas}
      hint={f.addHint}
      lists={own}
      counts={opened.counts}
      inLists={noLists}
      online={online}
      onChange={change}
      onNewList={() => {
        carryItem(item);
        setOpened(null);
        router.push('/lists/new?type=gift' as Href);
      }}
      onClose={() => setOpened(null)}
    />
  ) : null;
  return { open, sheet };
}
const noLists: ReadonlySet<string> = new Set();

/**
 * Spec 115 FR-011: Save to our recipes, by the recipe's id at its maker's. Ours by the id it answers
 * with (a followed copy becomes ours as it is); null when it couldn't, which it has said.
 */
export function useSavePublicRecipe() {
  const { state, client, tracker } = useSession();
  const queryClient = useQueryClient();
  const toast = useToast();
  const familyId = state.status === 'ready' ? state.family.id : '';
  const [saving, setSaving] = useState<ReadonlySet<string>>(new Set());
  const save = async (recipeId: string, from: 'preview' | 'followed' | 'list' | 'more'): Promise<string | null> => {
    if (saving.has(recipeId)) return null;
    setSaving((s) => new Set(s).add(recipeId));
    const r = await askSources(client, { op: 'save_recipe', recipe_id: recipeId, language: titleLanguage() }, SavedPublicRecipe);
    if (r.ok) {
      tracker.track('public_recipe_saved', { from });
      await Promise.all([queryClient.invalidateQueries({ queryKey: ['recipes', familyId] }), queryClient.invalidateQueries({ queryKey: ['list_recipes', familyId] })]);
      toast.show({ text: f.saved });
    } else toast.show({ text: r.reason === 'not_found' ? strings.recipePage.other.gone : f.saveFailed, tone: 'warn' });
    setSaving((s) => new Set([...s].filter((id) => id !== recipeId)));
    return r.ok ? r.data.recipe_id : null;
  };
  return { save, saving };
}

/** Spec 115 FR-015: Hide {maker}'s lists for the whole family, with Undo, and Show again. */
export function useHiddenMakers() {
  const { state, client, tracker } = useSession();
  const queryClient = useQueryClient();
  const toast = useToast();
  const familyId = state.status === 'ready' ? state.family.id : '';
  const count = useQuery({ queryKey: hiddenMakersKey(familyId), queryFn: () => loadHiddenMakers(client), enabled: familyId !== '' });
  // Also under `list_sources`: what was found leaves, or comes back, everywhere it shows.
  const refresh = () => Promise.all([queryClient.invalidateQueries({ queryKey: ['list_sources', familyId] }), refreshFollowed(queryClient, familyId)]);
  const showAgain = async (hidden?: string) => {
    await showMakers(client, hidden);
    tracker.track('public_maker_shown', {});
    await refresh();
  };
  return {
    count: count.data ?? 0,
    hide: async (ref: string, maker: string): Promise<boolean> => {
      let hidden: string;
      try {
        hidden = await hideMaker(client, ref);
      } catch {
        toast.show({ text: f.hideFailed, tone: 'warn' });
        return false;
      }
      tracker.track('public_maker_hidden', {});
      void refresh();
      toast.show({ text: f.hidden(maker), undoFailed: f.showFailed, onUndo: () => showAgain(hidden) });
      return true;
    },
    showAgain: () => void showAgain().catch(() => toast.show({ text: f.showFailed, tone: 'warn' })),
  };
}

/** FR-009, NC-17: Unfollow, at once, with Undo; the list waits in Recently deleted for 30 days. */
export function useUnfollow() {
  const { state, client, tracker } = useSession();
  const queryClient = useQueryClient();
  const toast = useToast();
  const familyId = state.status === 'ready' ? state.family.id : '';
  // A recipe list's recipes come and go with it (spec 115 FR-014).
  const refresh = () => refreshFollowed(queryClient, familyId);
  return async (list: Pick<StoredList, 'id' | 'name' | 'type' | 'follows_source'>): Promise<boolean> => {
    try {
      await deleteList(client, list.id);
    } catch {
      toast.show({ text: f.unfollowFailed, tone: 'warn' });
      return false;
    }
    if (list.follows_source && list.type !== 'classic') tracker.track('list_unfollowed', { source: list.follows_source, type: list.type });
    void refresh();
    toast.show({
      text: f.unfollowed(list.name),
      undoFailed: strings.lists.undoFailed,
      onUndo: async () => {
        await deleteList(client, list.id, false);
        await refresh();
      },
    });
    return true;
  };
}
