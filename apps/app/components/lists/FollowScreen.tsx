import { useEffect, useEffectEvent, useMemo, useState } from 'react';
import { Linking } from 'react-native';
import { router, type Href } from 'expo-router';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { BrowseResult, PREVIEW_PAGE, SavedSourceList, SearchListsResult, SourceListPage, type FollowKind, type ListSource, type SourceList } from '@cocon/schemas';
import { SplitView, theme, useLayoutTier } from '@cocon/ui';
import { askSources, draftReport, failureOf, followOf, inOurLists, loadSources, ourRecipes, sourcesKey } from '../../lib/list-sources';
import { markListOpened } from '../../lib/lists';
import { titleLanguage, useFamilyToday } from '../../lib/movies';
import { useNotifications } from '../../lib/notifications-context';
import { useOnline } from '../../lib/online';
import { useSession } from '../../lib/session';
import { useToast } from '../../lib/toast';
import { useClock } from '../../lib/use-clock';
import { strings } from '../../strings';
import { RouteRail } from '../RouteRail';
import { FollowLists } from './FollowLists';
import { FollowPreview } from './FollowPreview';
import { SEARCH_DELAY_MS } from './TitleSearchSheet';
import { refreshFollowed, useAddItem, useAddToList, useHiddenMakers, useOurTitles, useSavePublicRecipe } from './use-follow';
import { useFamilyRecipes } from './use-recipe-lists';

const f = strings.lists.follow;

/** The function keeps Trakt's lists 6 hours; the app asks again after 10 minutes. */
const STALE_MS = 10 * 60_000;

/** Asks for answers with every kind of list, not only movies. */
const V = 2;

type Selected = Pick<SourceList, 'source' | 'ref'>;

/**
 * Lists to follow and a list before following it (spec 112 FR-003, FR-005, FR-014; every kind, spec 115): one page each;
 * from 960 the column beside the open list, the first one until another is picked.
 */
export function FollowScreen({ selected, onSelect, initialKind = 'all' }: { selected: Selected | null; onSelect: (list: Selected) => void; initialKind?: FollowKind }) {
  const { state, client, tracker } = useSession();
  const { tier } = useLayoutTier();
  const split = tier === 'expanded';
  const familyId = state.status === 'ready' ? state.family.id : '';
  const month = Number(useFamilyToday().slice(5, 7));
  const language = titleLanguage();
  const ours = useOurTitles();
  const online = useOnline();
  const makers = useHiddenMakers();
  const [kind, setKind] = useState<FollowKind>(initialKind);
  const [query, setQuery] = useState('');
  const [settled, setSettled] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setSettled(query.trim()), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [query]);
  const listing = split || !selected;
  const browse = useQuery({
    queryKey: sourcesKey(familyId, 'browse', kind, month, language),
    queryFn: () => loadSources(client, { op: 'browse', kind, month, language }, BrowseResult),
    enabled: familyId !== '' && listing,
    staleTime: STALE_MS,
    retry: false,
  });
  const search = useQuery({
    queryKey: sourcesKey(familyId, 'search', kind, settled, language),
    queryFn: async () => ({ query: settled, result: await loadSources(client, { op: 'search', kind, query: settled, language }, SearchListsResult) }),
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
      kind={kind}
      onKind={setKind}
      hidden={makers.count}
      onShowAgain={makers.showAgain}
      online={online}
      browse={browse.data}
      browseFailed={browse.data ? null : failureOf(browse.error)}
      onRetry={() => void (searching ? search.refetch() : browse.refetch())}
      query={query}
      onQuery={setQuery}
      found={searching && !search.isPlaceholderData ? search.data : undefined}
      searchFailed={searching && !search.data ? failureOf(search.error) : null}
      isFollowed={(l) => followOf(ours.lists ?? [], l.source, l.ref) !== undefined}
      onOpen={onSelect}
      onBack={back}
      tracker={tracker}
      current={current}
    />
  );
  const preview = current ? <FollowPreviewScreen key={`${current.source}:${current.ref}`} source={current.source} listRef={current.ref} opened={selected !== null} onBack={split ? undefined : back} onHidden={() => (split ? router.replace('/lists/follow' as Href) : back())} wide={split} /> : null;

  if (!split) return selected ? preview : lists;
  return (
    <SplitView rail={<RouteRail active="lists" tracker={tracker} onOpenTimers={() => router.push('/timers')} />} list={lists} listWidth={theme.layout.followList}>
      {preview}
    </SplitView>
  );
}

/** A list before following it, with its data (FR-005). `opened`: picked, not shown beside the column by itself. */
function FollowPreviewScreen({ source, listRef, opened, onBack, onHidden, wide }: { source: ListSource; listRef: string; opened: boolean; onBack?: () => void; onHidden: () => void; wide: boolean }) {
  const { state, client, tracker } = useSession();
  const queryClient = useQueryClient();
  const { maybeAsk } = useNotifications();
  const toast = useToast();
  const online = useOnline();
  const now = useClock();
  const familyId = state.status === 'ready' ? state.family.id : '';
  const language = titleLanguage();
  const ask = { source, ref: listRef, language };
  const ours = useOurTitles();
  const add = useAddToList(source);
  const item = useAddItem();
  const recipe = useSavePublicRecipe();
  const makers = useHiddenMakers();
  const [busy, setBusy] = useState<'follow' | 'copy' | null>(null);
  const [gone, setGone] = useState(false);
  const [more, setMore] = useState<{ items: SourceListPage['items'][number][]; asked: number }>({ items: [], asked: PREVIEW_PAGE });
  const [loadingMore, setLoadingMore] = useState(false);
  const page = useQuery({
    queryKey: sourcesKey(familyId, 'page', source, listRef, language),
    queryFn: () => loadSources(client, { op: 'preview', ...ask, offset: 0, v: V }, SourceListPage),
    enabled: familyId !== '',
    staleTime: STALE_MS,
    retry: false,
  });
  const type = page.data?.type;
  const viewed = useEffectEvent((shown: NonNullable<typeof type>) => tracker.track('follow_list_viewed', { source, type: shown }));
  useEffect(() => {
    if (opened && type) viewed(type);
  }, [opened, type]);

  const followed = followOf(ours.lists ?? [], source, listRef);
  const inLists = useMemo(
    () => inOurLists(page.data?.type === 'movie' ? page.data.all : [], ours.lists ?? [], ours.names ?? [], ours.watches ?? [], followed?.id),
    [page.data, ours.lists, ours.names, ours.watches, followed?.id],
  );

  const { recipes } = useFamilyRecipes(type === 'recipe');
  const haveRecipes = useMemo(() => ourRecipes(recipes ?? []), [recipes]);

  const save = async (op: 'follow' | 'copy') => {
    setBusy(op);
    const r = await askSources(client, { op, ...ask }, SavedSourceList);
    if (r.ok) {
      if (type && op === 'follow') tracker.track('list_followed', { source, type });
      else if (type) tracker.track('list_copied', { source, type, from: 'preview' });
      await refreshFollowed(queryClient, familyId);
      if (op === 'copy') toast.show({ text: f.copied });
      // Spec 118 FR-007: once, on an iPhone that hasn't been asked.
      else maybeAsk('follow');
    } else if (r.reason === 'not_found') setGone(true);
    else toast.show({ text: op === 'follow' ? f.followFailed : f.copyFailed, tone: 'warn' });
    setBusy(null);
  };

  /** "+ {n} more" loads the rest, 50 at a time, each shown as it comes. */
  const loadMore = async () => {
    setLoadingMore(true);
    const total = page.data?.all.length ?? 0;
    for (let offset = more.asked; offset < total; offset += PREVIEW_PAGE) {
      const r = await askSources(client, { op: 'preview', ...ask, offset, v: V }, SourceListPage);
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
        page={page.data && ({ ...page.data, items: [...page.data.items, ...more.items] } as SourceListPage)}
        left={Math.max(0, (page.data?.all.length ?? 0) - more.asked)}
        failure={gone ? 'not_found' : page.data ? null : failureOf(page.error)}
        onRetry={() => void page.refetch()}
        onBack={onBack}
        inLists={inLists}
        ourRecipes={haveRecipes}
        saving={recipe.saving}
        onOpenRecipe={(id) => router.push((haveRecipes.has(id) ? `/recipes/${haveRecipes.get(id)?.id}` : `/recipes/more/${id}`) as Href)}
        onSaveRecipe={(r) => void recipe.save(r.id, 'list')}
        onAddItem={item.open}
        onOpenShop={(url) => void Linking.openURL(url)}
        followed={followed !== undefined}
        busy={busy}
        loadingMore={loadingMore}
        online={online}
        now={now}
        tracker={tracker}
        onFollow={() => void save('follow')}
        onCopy={() => void save('copy')}
        onOpenFollowed={() => {
          if (!followed || followed.type === 'classic') return;
          markListOpened(followed.id);
          tracker.track('list_opened', { type: followed.type, from: 'tab' });
          router.push(`/lists/${followed.id}` as Href);
        }}
        onAdd={add.open}
        onMore={() => void loadMore()}
        onReport={() => {
          if (!list) return;
          draftReport(list);
          tracker.track('list_reported', { source, type: list.type });
          router.push('/settings/help/write?topic=problem' as Href);
        }}
        onHide={
          list?.source === 'cocon' && list.maker
            ? () => void makers.hide(listRef, list.maker ?? '').then((done) => done && onHidden())
            : undefined
        }
        wide={wide}
      />
      {add.sheet}
      {item.sheet}
    </>
  );
}
