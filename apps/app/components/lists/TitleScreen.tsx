import { useMemo } from 'react';
import { router, type Href } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { deleteWatch, loadList, loadTitle, loadTitleWatches, markWatched, removeTitle, updateWatch } from '@cocon/data';
import { useCalendarDisplay } from '../../lib/calendar-prefs';
import { listKey } from '../../lib/lists';
import { titleKeyOne, titleWatchesKey, useFamilyToday } from '../../lib/movies';
import { useOnline } from '../../lib/online';
import { useSession } from '../../lib/session';
import { useToast } from '../../lib/toast';
import { strings } from '../../strings';
import { TitlePage } from './TitlePage';
import { useAddToList } from './use-follow';
import type { WatchSaveOutcome } from './WatchSheet';

const p = strings.lists.movies.page;

/** A title's page with its data (spec 109 FR-006): the title, the family's watches of it, members. */
export function TitleScreen({ listId, titleId }: { listId: string | null; titleId: string | null }) {
  const { state, client, tracker } = useSession();
  const queryClient = useQueryClient();
  const online = useOnline();
  const toast = useToast();
  const { prefs } = useCalendarDisplay();
  const familyId = state.status === 'ready' ? state.family.id : '';
  const members = state.status === 'ready' ? state.members : [];
  const enabled = familyId !== '' && listId !== null && titleId !== null;
  const list = useQuery({ queryKey: listKey(familyId, listId ?? ''), queryFn: () => (listId ? loadList(client, listId) : null), enabled });
  const title = useQuery({ queryKey: titleKeyOne(familyId, titleId ?? ''), queryFn: () => (titleId ? loadTitle(client, titleId) : null), enabled });
  const watches = useQuery({ queryKey: titleWatchesKey(familyId), queryFn: () => loadTitleWatches(client), enabled: familyId !== '' });
  const mine = useMemo(
    () => (title.data ? (watches.data ?? []).filter((w) => w.tmdb_id === title.data?.tmdb_id && w.kind === title.data.kind) : []),
    [title.data, watches.data],
  );
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['list_titles', familyId] });
  const back = () => (router.canGoBack() ? router.back() : router.replace(`/lists/${listId ?? ''}` as Href));
  const today = useFamilyToday();
  const t = title.data;
  const addToList = useAddToList(list.data?.follows_source ?? 'trakt');

  const save = async (run: () => Promise<unknown>): Promise<WatchSaveOutcome> => {
    try {
      await run();
      await refresh();
      return 'saved';
    } catch (error) {
      return error instanceof Error && error.message === 'watch_taken' ? 'taken' : 'failed';
    }
  };

  return (
    <>
    <TitlePage
      title={title.isError && t === undefined ? null : t}
      listName={list.data?.name ?? strings.lists.title}
      watches={mine}
      members={members}
      today={today}
      weekStartsOn={prefs.weekStartsOn}
      tracker={tracker}
      online={online}
      onBack={back}
      onWatchedToday={async () => {
        if (!t) return false;
        let ok = true;
        try {
          await markWatched(client, t);
        } catch {
          ok = false;
          toast.show({ text: strings.lists.movies.markFailed, tone: 'warn' });
        }
        await refresh();
        return ok;
      }}
      onAddWatch={(change) => save(async () => (t ? markWatched(client, t, { on: change.watched_on, who: change.who }) : undefined))}
      onUpdateWatch={(id, change) => save(() => updateWatch(client, id, change))}
      onDeleteWatch={async (id) => {
        try {
          await deleteWatch(client, id);
          await refresh();
          return true;
        } catch {
          return false;
        }
      }}
      onFind={(name) => router.navigate(`/lists/${listId ?? ''}?q=${encodeURIComponent(name)}` as Href)}
      onAddToList={t && list.data?.follows_source ? () => addToList.open(t) : undefined}
      onRemove={() => {
        if (!t) return;
        void removeTitle(client, t.id)
          .then(() => {
            void refresh();
            back();
            toast.show({
              text: p.removed(t.title),
              undoFailed: p.removeFailed,
              onUndo: async () => {
                await removeTitle(client, t.id, false);
                await refresh();
              },
            });
          })
          .catch(() => toast.show({ text: p.removeFailed, tone: 'warn' }));
      }}
    />
    {addToList.sheet}
    </>
  );
}
