import { useEffect, useEffectEvent, useMemo, useState } from 'react';
import { Linking } from 'react-native';
import { router, type Href } from 'expo-router';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { BrowseResult, PREVIEW_PAGE, SavedSourceList, SearchListsResult, SourceListPage, type ListSource, type PublicListType, type SourceList } from '@cocon/schemas';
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

/** /lists/follow for one kind (spec 119 FR-005). */
const kindPage = (kind: PublicListType) => `/lists/follow?kind=${kind}` as Href;

/** A list before following it: what its page shows. */
function useListPage(source: ListSource, ref: string) {
  const { state, client } = useSession();
  const familyId = state.status === 'ready' ? state.family.id : '';
  const language = titleLanguage();
  return useQuery({
    queryKey: sourcesKey(familyId, 'page', source, ref, language),
    queryFn: () => loadSources(client, { op: 'preview', source, ref, language, offset: 0, v: V }, SourceListPage),
    enabled: familyId !== '',
    staleTime: STALE_MS,
    retry: false,
  });
}

/** A list's kind, for the lists beside it (spec 119 FR-008): its own once loaded, else what its address says; null until known. */
export function useListKind({ source, ref }: Selected, hint: PublicListType | undefined): PublicListType | null {
  const page = useListPage(source, ref);
  return source === 'trakt' ? 'movie' : (page.data?.type ?? hint ?? null);
}

/**
 * Lists to follow, one kind at a time (spec 119), and a list before following it (spec 112 FR-005): one page
 * each; from 960 the column beside the open list, the first one until another is picked. `kind` is null while an
 * open list's isn't known: it shows alone. `onDeselect`: back to the first list, the search kept.
 */
export function FollowScreen({ kind, selected, onSelect, onDeselect }: { kind: PublicListType | null; selected: Selected | null; onSelect: (list: Selected) => void; onDeselect?: () => void }) {
  const { state, client, tracker } = useSession();
  const { tier } = useLayoutTier();
  const wide = tier === 'expanded';
  const split = wide && kind !== null;
  const familyId = state.status === 'ready' ? state.family.id : '';
  const month = Number(useFamilyToday().slice(5, 7));
  const language = titleLanguage();
  const ours = useOurTitles();
  const online = useOnline();
  const makers = useHiddenMakers();
  const [query, setQuery] = useState('');
  const [settled, setSettled] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setSettled(query.trim()), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [query]);
  const listing = split || !selected;
  const browse = useQuery({
    queryKey: sourcesKey(familyId, 'browse', kind ?? '', month, language),
    queryFn: () => loadSources(client, { op: 'browse', kind, month, language }, BrowseResult),
    enabled: familyId !== '' && kind !== null && listing,
    staleTime: STALE_MS,
    retry: false,
  });
  const search = useQuery({
    queryKey: sourcesKey(familyId, 'search', kind ?? '', settled, language),
    queryFn: async () => ({ query: settled, result: await loadSources(client, { op: 'search', kind, query: settled, language }, SearchListsResult) }),
    enabled: familyId !== '' && kind !== null && listing && settled !== '',
    staleTime: STALE_MS,
    // The words typed stay on this device's memory only, and not for long.
    gcTime: STALE_MS,
    retry: false,
    placeholderData: keepPreviousData,
  });
  // Opened from outside the app, a list goes back to its kind's page; that page, to Lists.
  const back = () => (router.canGoBack() ? router.back() : router.replace(selected && kind && !split ? kindPage(kind) : ('/lists' as Href)));
  const searching = query.trim() !== '' && settled !== '';
  // Until typing settles, what was shown stays.
  const first = searching ? search.data?.result.lists[0] : (browse.data?.season[0] ?? browse.data?.popular[0]);
  const current = selected ?? (split && first ? { source: first.source, ref: first.ref } : null);

  const lists = kind ? (
    <FollowLists
      variant={split ? 'column' : 'page'}
      kind={kind}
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
  ) : undefined;
  const preview = current ? <FollowPreviewScreen key={`${current.source}:${current.ref}`} source={current.source} listRef={current.ref} opened={selected !== null} onBack={split ? undefined : back} onHidden={() => (!split ? back() : onDeselect ? onDeselect() : router.replace(kindPage(kind)))} wide={split} /> : null;

  if (!wide) return selected ? preview : lists;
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
  const page = useListPage(source, listRef);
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
