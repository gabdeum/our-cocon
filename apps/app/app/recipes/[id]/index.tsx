import { ConvertPanel, ScalePanel } from '../../../components/recipes/RecipeSheetPanels';
import { useCallback, useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams, type Href } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { loadCook, loadFollowedRecipeLink, loadOpenCooks } from '@cocon/data';
import { MAX_TRACKED_STEPS } from '@cocon/schemas';
import { useLayoutTier } from '@cocon/ui';
import { RouteRail } from '../../../components/RouteRail';
import { AlreadyCookingSheet } from '../../../components/cooking/AlreadyCookingSheet';
import { useCookActions } from '../../../components/cooking/use-cook-actions';
import { RecipePage, type RecipeTab } from '../../../components/recipes/RecipePage';
import { RecipeWithList } from '../../../components/recipes/RecipeWithList';
import { useSavePublicRecipe } from '../../../components/lists/use-follow';
import { useRecipeInLists } from '../../../components/recipes/use-recipe-in-lists';
import { useRecipeList } from '../../../components/recipes/use-recipe-list';
import { recipeLayout } from '../../../lib/recipe-layout';
import { useCalendarDisplay } from '../../../lib/calendar-prefs';
import { useCooked, useOpenCooks, type CookSession } from '../../../lib/cook-sessions';
import { loadRecipe, recipeKey } from '../../../lib/recipe';
import { deviceStorage } from '../../../lib/recipe-choices';
import { recipePhotoPaths, useRecipePhotoUrls } from '../../../lib/recipe-photo';
import { useCookingSettings } from '../../../lib/recipe-settings';
import { draftRecipeReport } from '../../../lib/list-sources';
import { shareListLink } from '../../../lib/list-share';
import { useToast } from '../../../lib/toast';
import { useSession } from '../../../lib/session';
import { trackUsage } from '../../../lib/usage';
import { strings } from '../../../strings';

// The recipe's own pages: share, edit, add-to-groceries, cook, scale, convert.
const recipeRoute = (id: string, page: string) => `/recipes/${id}/${page}` as Href;

/**
 * /recipes/[id] (spec 008): the recipe page. `?tab=steps` opens the Steps tab (009). `?cooked=<id>`
 * shows the Done toast for a cook cooking mode just logged (spec 051 FR-005). From 960 the rail and
 * the Recipes list sit beside it (spec 067): picking another recipe swaps it on this same route.
 */
export default function RecipeRoute() {
  const params = useLocalSearchParams<{ id: string; tab?: string; cooked?: string; servings?: string }>();
  // A link with a malformed id is a recipe that isn't there, not a failed load.
  const parsed = z.uuid().safeParse(params.id);
  const id = parsed.success ? parsed.data : null;
  const tab = params.tab;
  const { state, client, tracker } = useSession();
  const toast = useToast();
  const familyId = state.status === 'ready' ? state.family.id : null;
  const members = state.status === 'ready' ? state.members : [];
  const userId = state.status === 'ready' ? state.userId : '';
  const recipe = useQuery({
    queryKey: recipeKey(familyId ?? '', id ?? ''),
    queryFn: () => (id ? loadRecipe(client, id) : null),
    enabled: familyId !== null && id !== null,
  });
  const cooking = useCookingSettings(recipe.data?.overrides);
  // Spec 079: a recipe was viewed.
  useEffect(() => {
    if (familyId && id) trackUsage(client, 'recipes');
  }, [client, familyId, id]);
  const photoUrls = useRecipePhotoUrls(client, familyId, recipePhotoPaths(recipe.data));
  const inLists = useRecipeInLists(recipe.data, recipe.data?.photo_path ? photoUrls[recipe.data.photo_path] : undefined);
  const theirs = recipe.data?.followed_from ?? null;
  const { save, saving } = useSavePublicRecipe();
  const cook = useOpenCooks().data?.find((s) => s.recipe_id === id) ?? null;
  const cooked = useCooked(id).data ?? null;
  const { use24h } = useCalendarDisplay().prefs;
  const actions = useCookActions();
  const [busy, setBusy] = useState<CookSession | null>(null);
  const go = (page: string) => () => {
    if (id) router.push(recipeRoute(id, page));
  };
  const shareTheirs = async () => {
    if (!id) return;
    try {
      const link = await loadFollowedRecipeLink(client, id);
      if (!link) toast.show({ text: strings.lists.follow.gone });
      else if ((await shareListLink(link.name, link.token)) === 'copied') toast.show({ text: strings.groceryShare.copiedBanner });
    } catch {
      toast.show({ text: strings.lists.publicList.shareFailed, tone: 'warn' });
    }
  };
  const edit = () => {
    if (!id) return;
    tracker.track('recipe_edit_opened', { from: 'top_bar' });
    router.push(`${recipeRoute(id, 'edit')}?section=details` as Href);
  };
  const cookAt = (query: string) => {
    if (id) router.push(`${recipeRoute(id, 'cook')}?${query}` as Href);
  };
  // FR-002: a fresh look first, so a cook someone started a moment ago is resumed, not doubled.
  const start = async () => {
    if (!id) return;
    const open = (await loadOpenCooks(client).catch(() => [])).find((s) => s.recipe_id === id);
    if (open) setBusy(open);
    else cookAt('start=new');
  };
  const resume = (step?: string) => {
    if (cook) tracker.track('cook_resumed', { from: 'recipe', step: Math.min(cook.current_step + 1, MAX_TRACKED_STEPS) });
    cookAt(step ? `step=${encodeURIComponent(step)}&from=recipe` : 'from=recipe');
  };

  // Back from cooking mode's "Done cooking": the Done toast for that cook.
  const cookedId = z.uuid().safeParse(params.cooked).data ?? null;
  useEffect(() => {
    if (!cookedId || !recipe.data) return;
    router.setParams({ cooked: undefined });
    void loadCook(client, cookedId)
      .then((session) => (session ? actions.showDone(session, recipe.data?.name ?? '') : undefined))
      .catch(() => undefined);
    // Once per cook logged.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cookedId, recipe.data?.id]);

  // Back from the scale sheet (013), the page reads the choices it saved.
  const [visit, setVisit] = useState(0);
  useFocusEffect(useCallback(() => setVisit((v) => v + 1), []));
  const back = () => (router.canGoBack() ? router.back() : router.replace('/recipes'));
  const { tier, width } = useLayoutTier();
  const layout = recipeLayout(tier, width, Platform.OS === 'web');
  const list = useRecipeList(layout.split);
  // SC-002: the URL changes (web), the list stays; a recipe's own params don't carry over.
  const pick = (next: string) => {
    setBusy(null);
    router.setParams({ id: next, tab: undefined, servings: undefined, cooked: undefined });
  };
  const name = (uid: string | null) => members.find((m) => m.user_id === uid)?.display_name ?? strings.recipe.formerMember;
  return (
    <RecipeWithList
      layout={layout}
      list={list}
      rail={<RouteRail active="recipes" tracker={tracker} onOpenTimers={() => router.push('/timers')} />}
      currentId={id ?? undefined}
      onPick={pick}
    >
      <RecipePage
        // Another recipe starts fresh: its own choices, scroll and options.
        key={id}
        layout={layout}
        recipe={id ? recipe.data : null}
        failed={recipe.isError && recipe.data === undefined}
        onRetry={() => void recipe.refetch()}
        members={members}
        userId={userId}
        tracker={tracker}
        tab={tab === 'steps' ? 'steps' : 'ingredients'}
        onTabChange={(next: RecipeTab) => router.setParams({ tab: next })}
        storage={deviceStorage}
        onBack={layout.split ? undefined : back}
        // A followed recipe has no link of ours: Share sends its maker's public list (spec 115).
        onShare={theirs ? () => void shareTheirs() : go('share')}
        followed={
          theirs && recipe.data
            ? {
                // It becomes ours as it is, under the same id: this page turns into our own recipe's.
                onSave: () => void save(theirs, 'followed'),
                saving: saving.has(theirs),
                onReport: () => {
                  draftRecipeReport({ id: theirs, name: recipe.data?.name ?? '' }, inLists.from ?? null);
                  tracker.track('public_recipe_reported', {});
                  router.push('/settings/help/write?topic=problem' as Href);
                },
              }
            : undefined
        }
        onEdit={edit}
        onAddToGroceries={go('add-to-groceries')}
        onStart={() => void start()}
        cook={cook}
        cooked={cooked}
        onCookResume={() => resume()}
        onCookDone={() => {
          if (cook && recipe.data) void actions.finish(cook, recipe.data.name);
        }}
        onCookCancel={() => {
          if (cook) void actions.cancel(cook);
        }}
        use24h={use24h}
        onOpenStep={(step) => (cook ? resume(step) : cookAt(`step=${encodeURIComponent(step)}&from=recipe&start=new`))}
        onOpenTimers={() => router.push('/timers')}
        onScaleByIngredient={go('scale')}
        onConvert={go('convert')}
        optionsPage={(page, closeOptions) =>
          page === 'scale' ? (
            <ScalePanel
              recipeId={id ?? undefined}
              onClose={(saved) => {
                closeOptions();
                // The page reads back the choice the sheet saved.
                if (saved) setVisit((v) => v + 1);
              }}
            />
          ) : (
            <ConvertPanel recipeId={id ?? undefined} onClose={closeOptions} />
          )
        }
        visit={visit}
        openAtServings={z.coerce.number().int().min(1).max(50).safeParse(params.servings).data}
        photoUrls={photoUrls}
        cooking={cooking}
        lists={inLists.chip}
      />
      {inLists.sheet}
      <AlreadyCookingSheet
        cook={busy ? { member: name(busy.started_by), step: busy.current_step + 1, mine: busy.started_by === userId } : null}
        onResume={() => {
          setBusy(null);
          if (id) tracker.track('cook_started', { recipe_id: id, resumed_existing: true });
          cookAt('from=recipe');
        }}
        onStartOver={() => {
          setBusy(null);
          cookAt('start=over');
        }}
        onClose={() => setBusy(null)}
      />
    </RecipeWithList>
  );
}
