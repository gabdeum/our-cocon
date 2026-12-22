import { useEffect, useEffectEvent, useMemo, useState } from 'react';
import { router, type Href } from 'expo-router';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { BrowseResult, PREVIEW_PAGE, SavedSourceList, SearchListsResult, SourceListPage, type ListSource, type SourceList, type TitleDetails } from '@cocon/schemas';
import { SplitView, theme, useLayoutTier } from '@cocon/ui';
import { askSources, draftReport, followOf, inOurLists, loadSources, sourcesKey, type SourceFailure } from '../../lib/list-sources';
import { listsKey, markListOpened } from '../../lib/lists';
import { titleLanguage, useFamilyToday } from '../../lib/movies';
import { useOnline } from '../../lib/online';
import { useSession } from '../../lib/session';
import { useToast } from '../../lib/toast';
import { useClock } from '../../lib/use-clock';
import { strings } from '../../strings';
import { RouteRail } from '../RouteRail';
import { FollowLists } from './FollowLists';
import { FollowPreview } from './FollowPreview';
import { SEARCH_DELAY_MS } from './TitleSearchSheet';
import { useAddToList, useOurTitles } from './use-follow';

const f = strings.lists.follow;

/** The function keeps Trakt's lists 6 hours; the app asks again after 10 minutes. */
const STALE_MS = 10 * 60_000;

const reasonOf = (error: Error | null): SourceFailure | null =>
  error ? (error.message === 'too_many' || error.message === 'not_found' ? error.message : 'unavailable') : null;

type Selected = Pick<SourceList, 'source' | 'ref'>;

/**
 * Lists to follow and a list before following it (spec 112 FR-003, FR-005, FR-014): one page each;
 * from 960 the column beside the open list, the first one until another is picked.
 */
export function FollowScreen({ selected, onSelect }: { selected: Selected | null; onSelect: (list: Selected) => void }) {
  const { state, client, tracker } = useSession();
  const { tier } = useLayoutTier();
  const split = tier === 'expanded';
  const familyId = state.status === 'ready' ? state.family.id : '';
  const month = Number(useFamilyToday().slice(5, 7));
  const language = titleLanguage();
  const ours = useOurTitles();
  const [query, setQuery] = useState('');
  const [settled, setSettled] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setSettled(query.trim()), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [query]);
  const listing = split || !selected;
  const browse = useQuery({
    queryKey: sourcesKey(familyId, 'browse', month, language),
    queryFn: () => loadSources(client, { op: 'browse', month, language }, BrowseResult),
    enabled: familyId !== '' && listing,
    staleTime: STALE_MS,
    retry: false,
  });
  const search = useQuery({
    queryKey: sourcesKey(familyId, 'search', settled, language),
    queryFn: async () => ({ query: settled, result: await loadSources(client, { op: 'search', query: settled, language }, SearchListsResult) }),
    enabled: familyId !== '' && listing && settled !== '',
    staleTime: STALE_MS,
    // The words typed stay on this device's memory only, and not for long.
    gcTime: STALE_MS,
    retry: false,
    placeholderData: keepPreviousData,
  });
  const back = () => (router.canGoBack() ? router.back() : router.replace('/lists' as Href));
  const searching = query.trim() !== '' && settled !== '';
  // Until typing settles, what was shown stays.
  const first = searching ? search.data?.result.lists[0] : (browse.data?.season[0] ?? browse.data?.popular[0]);
  const current = selected ?? (split && first ? { source: first.source, ref: first.ref } : null);

  const lists = (
    <FollowLists
      variant={split ? 'column' : 'page'}
      browse={browse.data}
      browseFailed={browse.data ? null : reasonOf(browse.error)}
      onRetry={() => void (searching ? search.refetch() : browse.refetch())}
      query={query}
      onQuery={setQuery}
      found={searching && !search.isPlaceholderData ? search.data : undefined}
      searchFailed={searching && !search.data ? reasonOf(search.error) : null}
      isFollowed={(l) => followOf(ours.lists ?? [], l.source, l.ref) !== undefined}
      onOpen={onSelect}
      onBack={back}
      tracker={tracker}
      current={current}
    />
  );
  const preview = current ? <FollowPreviewScreen key={`${current.source}:${current.ref}`} source={current.source} listRef={current.ref} opened={selected !== null} onBack={split ? undefined : back} wide={split} /> : null;

  if (!split) return selected ? preview : lists;
  return (
    <SplitView rail={<RouteRail active="lists" tracker={tracker} onOpenTimers={() => router.push('/timers')} />} list={lists} listWidth={theme.layout.followList}>
      {preview}
    </SplitView>
  );
}

/** A list before following it, with its data (FR-005). `opened`: picked, not shown beside the column by itself. */
function FollowPreviewScreen({ source, listRef, opened, onBack, wide }: { source: ListSource; listRef: string; opened: boolean; onBack?: () => void; wide: boolean }) {
  const { state, client, tracker } = useSession();
  const queryClient = useQueryClient();
  const toast = useToast();
  const online = useOnline();
  const now = useClock();
  const familyId = state.status === 'ready' ? state.family.id : '';
  const language = titleLanguage();
  const ask = { source, ref: listRef, language };
  const ours = useOurTitles();
  const add = useAddToList(source);
  const [busy, setBusy] = useState<'follow' | 'copy' | null>(null);
  const [gone, setGone] = useState(false);
  const [more, setMore] = useState<{ items: TitleDetails[]; asked: number }>({ items: [], asked: PREVIEW_PAGE });
  const [loadingMore, setLoadingMore] = useState(false);
  const page = useQuery({
    queryKey: sourcesKey(familyId, 'page', source, listRef, language),
    queryFn: () => loadSources(client, { op: 'preview', ...ask, offset: 0 }, SourceListPage),
    enabled: familyId !== '',
    staleTime: STALE_MS,
    retry: false,
  });
  const viewed = useEffectEvent(() => tracker.track('follow_list_viewed', { source }));
  useEffect(() => {
    if (opened) viewed();
  }, [opened]);

  const followed = followOf(ours.lists ?? [], source, listRef);
  const inLists = useMemo(
    () => inOurLists(page.data?.all ?? [], ours.lists ?? [], ours.names ?? [], ours.watches ?? [], followed?.id),
    [page.data, ours.lists, ours.names, ours.watches, followed?.id],
  );

  const save = async (op: 'follow' | 'copy') => {
    setBusy(op);
    const r = await askSources(client, { op, ...ask }, SavedSourceList);
    if (r.ok) {
      if (op === 'follow') tracker.track('list_followed', { source });
      else tracker.track('list_copied', { source, from: 'preview' });
      await Promise.all([queryClient.invalidateQueries({ queryKey: listsKey(familyId) }), queryClient.invalidateQueries({ queryKey: ['list_titles', familyId] })]);
      if (op === 'copy') toast.show({ text: f.copied });
    } else if (r.reason === 'not_found') setGone(true);
    else toast.show({ text: op === 'follow' ? f.followFailed : f.copyFailed, tone: 'warn' });
    setBusy(null);
  };

  /** "+ {n} more" loads the rest, 50 at a time, each shown as it comes. */
  const loadMore = async () => {
    setLoadingMore(true);
    const total = page.data?.all.length ?? 0;
    for (let offset = more.asked; offset < total; offset += PREVIEW_PAGE) {
      const r = await askSources(client, { op: 'preview', ...ask, offset }, SourceListPage);
      if (!r.ok) {
        toast.show({ text: r.reason === 'too_many' ? f.tooMany : f.loadFailed, tone: 'warn' });
        break;
      }
      setMore((m) => ({ items: [...m.items, ...r.data.items], asked: offset + PREVIEW_PAGE }));
    }
    setLoadingMore(false);
  };

  const list = page.data?.list;
  return (
    <>
      <FollowPreview
        page={page.data}
        items={[...(page.data?.items ?? []), ...more.items]}
        left={Math.max(0, (page.data?.all.length ?? 0) - more.asked)}
        failure={gone ? 'not_found' : page.data ? null : reasonOf(page.error)}
        onRetry={() => void page.refetch()}
        onBack={onBack}
        inLists={inLists}
        followed={followed !== undefined}
        busy={busy}
        loadingMore={loadingMore}
        online={online}
        now={now}
        tracker={tracker}
        onFollow={() => void save('follow')}
        onCopy={() => void save('copy')}
        onOpenFollowed={() => {
          if (!followed) return;
          markListOpened(followed.id);
          tracker.track('list_opened', { type: 'movie', from: 'tab' });
          router.push(`/lists/${followed.id}` as Href);
        }}
        onAdd={add.open}
        onMore={() => void loadMore()}
        onReport={() => {
          if (!list) return;
          draftReport(list);
          tracker.track('list_reported', { source });
          router.push('/settings/help/write?topic=problem' as Href);
        }}
        wide={wide}
      />
      {add.sheet}
    </>
  );
}
