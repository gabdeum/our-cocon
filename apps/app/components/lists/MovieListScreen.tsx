import { useCallback, useMemo, useState } from 'react';
import { router, type Href } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { titleKey, type FoundTitle } from '@cocon/schemas';
import { addTitle, loadTitles, loadTitleWatches, markWatched, type StoredList } from '@cocon/data';
import { fetchTitleDetails, searchTitles, titlesKey, titleWatchesKey, useFamilyToday } from '../../lib/movies';
import { useOnline } from '../../lib/online';
import { useSession } from '../../lib/session';
import { useToast } from '../../lib/toast';
import { strings } from '../../strings';
import type { GuestEdit } from './GuestEditLine';
import { MovieList } from './MovieList';
import { TitleSearchSheet, type AddOutcome } from './TitleSearchSheet';

export interface MovieListScreenProps {
  id: string;
  list: StoredList | null | undefined;
  /** How many families follow it, when it's public. */
  followers?: number;
  guestEdit?: GuestEdit | null;
  /** A name tapped on a title page: the list opens searched for it (FR-006). */
  query?: string;
  onBack?: () => void;
  onSettings: () => void;
  onShare?: () => void;
}

/** The movie list's data: its titles, the family's watches, the eye and the add sheet (spec 109). */
export function MovieListScreen({ id, list, followers, guestEdit, query, onBack, onSettings, onShare }: MovieListScreenProps) {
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
        followers={followers}
        guestEdit={guestEdit}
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
