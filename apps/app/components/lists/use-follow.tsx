import { useMemo, useState } from 'react';
import { router, type Href } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { TitleDetails, titleKey, type ListSource } from '@cocon/schemas';
import { addTitle, deleteList, loadLists, loadTitleNames, loadTitleWatches, removeTitle, type StoredList } from '@cocon/data';
import { listsKey } from '../../lib/lists';
import { titleNamesKey, titleWatchesKey } from '../../lib/movies';
import { useOnline } from '../../lib/online';
import { useSession } from '../../lib/session';
import { useToast } from '../../lib/toast';
import { strings } from '../../strings';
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

/** FR-009, NC-17: Unfollow, at once, with Undo; the list waits in Recently deleted for 30 days. */
export function useUnfollow() {
  const { state, client, tracker } = useSession();
  const queryClient = useQueryClient();
  const toast = useToast();
  const familyId = state.status === 'ready' ? state.family.id : '';
  const refresh = () => queryClient.invalidateQueries({ queryKey: listsKey(familyId) });
  return async (list: Pick<StoredList, 'id' | 'name' | 'follows_source'>): Promise<boolean> => {
    try {
      await deleteList(client, list.id);
    } catch {
      toast.show({ text: f.unfollowFailed, tone: 'warn' });
      return false;
    }
    if (list.follows_source) tracker.track('list_unfollowed', { source: list.follows_source });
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
