import { useCallback, useEffect, useEffectEvent, useMemo, useState } from 'react';
import { router, type Href } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { SYNC_AFTER_HOURS, SyncResult, titleKey, type FoundTitle } from '@cocon/schemas';
import { addTitle, loadTitles, loadTitleWatches, markWatched, takeFollowEnded, type StoredList } from '@cocon/data';
import { askSources } from '../../lib/list-sources';
import { listsKey } from '../../lib/lists';
import { fetchTitleDetails, searchTitles, titlesKey, titleWatchesKey, useFamilyToday } from '../../lib/movies';
import { useOnline } from '../../lib/online';
import { useSession } from '../../lib/session';
import { useToast } from '../../lib/toast';
import { strings } from '../../strings';
import { MovieList } from './MovieList';
import { TitleSearchSheet, type AddOutcome } from './TitleSearchSheet';

export interface MovieListScreenProps {
  id: string;
  list: StoredList | null | undefined;
  /** A name tapped on a title page: the list opens searched for it (FR-006). */
  query?: string;
  onBack?: () => void;
  onSettings: () => void;
  onShare?: () => void;
}

/** The movie list's data: its titles, the family's watches, the eye and the add sheet (spec 109). */
export function MovieListScreen({ id, list, query, onBack, onSettings, onShare }: MovieListScreenProps) {
  const { state, client, tracker } = useSession();
  const queryClient = useQueryClient();
  const online = useOnline();
  const toast = useToast();
  const familyId = state.status === 'ready' ? state.family.id : '';
  const [adding, setAdding] = useState(false);
  const titles = useQuery({ queryKey: titlesKey(familyId, id), queryFn: () => loadTitles(client, id), enabled: familyId !== '' });
  const watches = useQuery({ queryKey: titleWatchesKey(familyId), queryFn: () => loadTitleWatches(client), enabled: familyId !== '' });
  const inList = useMemo(() => new Set((titles.data ?? []).map(titleKey)), [titles.data]);
  const today = useFamilyToday();
  const refresh = useCallback(() => queryClient.invalidateQueries({ queryKey: ['list_titles', familyId] }), [queryClient, familyId]);
  const search = useCallback((q: string) => searchTitles(client, q), [client]);

  // Spec 112 FR-006: a followed list syncs when opened, if its last sync is over 6 hours old.
  const refreshAll = useCallback(() => Promise.all([refresh(), queryClient.invalidateQueries({ queryKey: listsKey(familyId) })]), [refresh, queryClient, familyId]);
  const source = list?.follows_source ?? null;
  const sync = useEffectEvent(async () => {
    const age = list?.synced_at ? Date.now() - Date.parse(list.synced_at) : Infinity;
    if (!source || !online || age < SYNC_AFTER_HOURS * 3_600_000) return;
    const r = await askSources(client, { op: 'sync', list_id: id }, SyncResult);
    if (r.ok && r.data.result !== 'fresh') await refreshAll();
  });
  useEffect(() => {
    if (source) void sync();
  }, [id, source]);
  // FR-011: a list that isn't shared any more says so once, to the first who opens it.
  const ended = list?.follow_ended_at ?? null;
  const sayEnded = useEffectEvent(async () => {
    const name = list?.name ?? '';
    const mine = await takeFollowEnded(client, id).catch(() => false);
    if (!mine) return;
    toast.show({ text: strings.lists.follow.ended(name) });
    await refreshAll();
  });
  useEffect(() => {
    if (ended) void sayEnded();
  }, [id, ended]);

  const add = async (t: FoundTitle, from: 'search' | 'person'): Promise<AddOutcome> => {
    const details = await fetchTitleDetails(client, t);
    if (!details.ok) return details.reason;
    try {
      await addTitle(client, id, details.details);
    } catch {
      return 'failed';
    }
    tracker.track('title_added', { kind: t.kind, from });
    void refresh();
    return 'added';
  };

  return (
    <>
      <MovieList
        // A name from a title page starts a fresh search.
        key={`${id}:${query ?? ''}`}
        list={list}
        titles={titles.data}
        watches={watches.data ?? []}
        failed={titles.isError && titles.data === undefined}
        onRetry={() => void titles.refetch()}
        today={today}
        initialQuery={query}
        tracker={tracker}
        online={online}
        onBack={onBack}
        onShare={onShare}
        onSettings={onSettings}
        onAdd={() => setAdding(true)}
        onOpen={(t) => router.push(`/lists/${id}/titles/${t.id}` as Href)}
        onMark={async (t) => {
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
      />
      {adding ? <TitleSearchSheet search={search} inList={inList} onAdd={add} onClose={() => setAdding(false)} /> : null}
    </>
  );
}
