import { useEffect, useEffectEvent, useMemo, useState } from 'react';
import { router, type Href } from 'expo-router';
import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import { MoreRecipesResult, RECIPE_SEARCH_MAX, RECIPE_SEARCH_PAGE } from '@cocon/schemas';
import { announce, SplitView, theme, useLayoutTier } from '@cocon/ui';
import { failureOf, followOf, loadSources, ourRecipes, sourcesKey, takeSearch } from '../../lib/list-sources';
import { arrangeLists } from '../../lib/lists';
import { useOnline } from '../../lib/online';
import { useSession } from '../../lib/session';
import { useToast } from '../../lib/toast';
import { useClock } from '../../lib/use-clock';
import { strings } from '../../strings';
import { listMenuPage } from '../lists/list-menu-pages';
import { SEARCH_DELAY_MS } from '../lists/TitleSearchSheet';
import { useSavePublicRecipe, useUnfollow } from '../lists/use-follow';
import { useListMenu } from '../lists/use-list-menu';
import { openList, shareHref, useDeleteList, useListsData } from '../lists/use-lists';
import { useFamilyRecipes } from '../lists/use-recipe-lists';
import { RouteRail } from '../RouteRail';
import { MoreRecipes, type MoreKind } from './MoreRecipes';
import { PublicRecipeScreen, type ViewedFrom } from './PublicRecipeScreen';

/** As Lists to follow: asked again after 10 minutes. */
const STALE_MS = 10 * 60_000;

/**
 * More recipes with its data (spec 116): one request finds recipes and lists; the family's own lists
 * are searched here. From 960 the column beside the open recipe, the first one until another is picked.
 */
export function MoreRecipesScreen({ selected, onSelect }: { selected: string | null; onSelect: (ref: string, from: Exclude<ViewedFrom, 'list'>) => void }) {
  const { state, client, tracker } = useSession();
  const { tier } = useLayoutTier();
  const split = tier === 'expanded';
  const familyId = state.status === 'ready' ? state.family.id : '';
  const online = useOnline();
  const toast = useToast();
  const now = useClock();
  const [kind, setKind] = useState<MoreKind>('recipes');
  const [query, setQuery] = useState(() => takeSearch() ?? '');
  const [settled, setSettled] = useState(query.trim());
  useEffect(() => {
    const timer = setTimeout(() => setSettled(query.trim()), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [query]);
  // Clearing the field shows the popular ones right away; only typing waits.
  const words = query.trim() === '' ? '' : settled;
  const searching = words !== '';
  const found = useInfiniteQuery({
    queryKey: sourcesKey(familyId, 'recipes', words),
    queryFn: ({ pageParam }) => loadSources(client, { op: 'recipes', offset: pageParam, ...(searching ? { query: words } : {}) }, MoreRecipesResult),
    initialPageParam: 0,
    getNextPageParam: (_last, pages) => {
      const next = pages.length * RECIPE_SEARCH_PAGE;
      return searching && next < Math.min(pages[0]?.total ?? 0, RECIPE_SEARCH_MAX) ? next : undefined;
    },
    enabled: familyId !== '',
    staleTime: STALE_MS,
    // The words typed stay on this device's memory only, and not for long.
    gcTime: STALE_MS,
    retry: false,
    placeholderData: keepPreviousData,
  });
  // While another search runs, what the last one found isn't this one's.
  const pages = found.isPlaceholderData ? undefined : found.data?.pages;
  const recipes = useMemo(() => {
    // One saved meanwhile can move the rest by a place: each shows once.
    const seen = new Set<string>();
    return pages?.flatMap((p) => p.recipes).filter((r) => !seen.has(r.id) && seen.add(r.id));
  }, [pages]);
  const total = pages?.[0]?.total ?? 0;
  const public_ = pages?.[0]?.lists;

  const data = useListsData();
  const { lists } = data;
  const others = useMemo(() => (public_ ?? []).filter((l) => !followOf(lists ?? [], l.source, l.ref)), [public_, lists]);
  // A search looks inside our lists too: it waits for the recipes in them, unless they can't load.
  const { recipes: familyRecipes, failed: recipesFailed } = useFamilyRecipes();
  const inside = words === '' || data.recipes !== undefined || recipesFailed || !lists?.some((l) => l.type === 'recipe');
  const yours = useMemo(
    () => (lists && inside ? arrangeLists(lists, data.groceries, data.pins, { ...data, query: words, filter: 'recipe', now }).sections.flatMap((s) => s.entries) : undefined),
    [lists, inside, data, words, now],
  );
  const del = useDeleteList();
  const unfollow = useUnfollow();
  const menu = useListMenu({
    entries: yours ?? [],
    online,
    menuPage: listMenuPage,
    onPin: data.onPin,
    onShare: (e) => router.push(shareHref(e)),
    onSettings: (e) => router.push(`/lists/${e.key}/settings` as Href),
    onDelete: (e) => {
      if (e.list?.follows_source) void unfollow(e.list);
      else if (e.list) del.ask(e.list);
    },
  });

  const ours = useMemo(() => ourRecipes(familyRecipes ?? []), [familyRecipes]);
  const { save, saving } = useSavePublicRecipe();

  // Once per settled search, never its words. A screen reader hears how many it found.
  const listCount = (yours?.length ?? 0) + others.length;
  const settledSearch = useEffectEvent((q: string) => {
    tracker.track('more_recipes_searched', { query_length: q.length, recipes: total, lists: listCount });
    if (kind === 'recipes') announce(total ? strings.recipes.resultCount(total) : strings.lists.recipes.noMatch(q));
    else announce(strings.moreRecipes.found(strings.moreRecipes.lists, listCount));
  });
  const yoursFailed = lists === undefined && data.failed === true;
  const ready = pages !== undefined && (yours !== undefined || yoursFailed);
  useEffect(() => {
    if (words && ready) settledSearch(words);
  }, [words, ready]);

  const from = searching ? 'search' : 'popular';
  const [viewedFrom, setViewedFrom] = useState<Exclude<ViewedFrom, 'list'>>(from);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/recipes' as Href));
  const open = (id: string) => {
    if (split) {
      setViewedFrom(from);
      return onSelect(id, from);
    }
    // One we have opens ours, saved or followed.
    const mine = ours.get(id);
    if (mine) router.push(`/recipes/${mine.id}` as Href);
    else onSelect(id, from);
  };
  const loadMore = async () => {
    const r = await found.fetchNextPage();
    if (r.isFetchNextPageError) toast.show({ text: failureOf(r.error) === 'too_many' ? strings.lists.follow.tooMany : strings.moreRecipes.loadFailed, tone: 'warn' });
  };
  const current = selected ?? (split ? (recipes?.[0]?.id ?? null) : null);

  const column = (
    <>
      <MoreRecipes
        variant={split ? 'column' : 'page'}
        kind={kind}
        onKind={setKind}
        query={query}
        onQuery={setQuery}
        words={words}
        recipes={recipes}
        total={total}
        others={others}
        nothingPublic={public_?.length === 0}
        yours={yours}
        yoursFailed={yoursFailed}
        onRetryYours={data.onRetry}
        menu={menu}
        failure={pages ? null : failureOf(found.error)}
        onRetry={() => void found.refetch()}
        left={found.hasNextPage && pages ? Math.min(RECIPE_SEARCH_PAGE, total - pages.length * RECIPE_SEARCH_PAGE) : 0}
        loadingMore={found.isFetchingNextPage}
        onMore={() => void loadMore()}
        ours={ours}
        saving={saving}
        onSave={(id) => void save(id, 'more')}
        online={online}
        onOpen={open}
        onOpenList={(l) => router.push(`/lists/follow/${l.source}/${l.ref}?kind=${l.type}` as Href)}
        onOpenYours={(e) => openList(e, tier, 'recipes', tracker)}
        onBack={back}
        tracker={tracker}
        current={current}
      />
      {del.dialog}
    </>
  );
  if (!split) return column;
  return (
    <SplitView rail={<RouteRail active="recipes" tracker={tracker} onOpenTimers={() => router.push('/timers')} />} list={column} listWidth={theme.layout.followList}>
      {current ? (
        <PublicRecipeScreen key={current} recipeRef={current} from={selected ? viewedFrom : null} onSave={(id) => void save(id, 'preview')} saving={saving.has(current)} ours={ours.get(current)} />
      ) : null}
    </SplitView>
  );
}
