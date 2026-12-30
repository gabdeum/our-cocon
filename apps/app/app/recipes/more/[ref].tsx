import { Platform } from 'react-native';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { loadLists } from '@cocon/data';
import { parsePublicRecipe } from '@cocon/schemas';
import { useLayoutTier } from '@cocon/ui';
import { useSavePublicRecipe } from '../../../components/lists/use-follow';
import { PublicRecipe } from '../../../components/recipes/PublicRecipe';
import { draftRecipeReport, failureOf, followOf, loadSources, sourcesKey } from '../../../lib/list-sources';
import { listsKey } from '../../../lib/lists';
import { useOnline } from '../../../lib/online';
import { recipeLayout } from '../../../lib/recipe-layout';
import { useCookingSettings } from '../../../lib/recipe-settings';
import { useSession } from '../../../lib/session';
import { config } from '../../../lib/tracker';

/** The photo links last an hour: a page opened again later asks for new ones. */
const STALE_MS = 30 * 60_000;

/** /recipes/more/[ref] (spec 115 FR-009): another family's recipe, by its id there, before saving it. */
export default function PublicRecipeRoute() {
  const params = useLocalSearchParams<{ ref: string }>();
  const ref = z.uuid().safeParse(params.ref).data ?? null;
  const { state, client, tracker } = useSession();
  const online = useOnline();
  const familyId = state.status === 'ready' ? state.family.id : '';
  const { save, saving } = useSavePublicRecipe();
  const cooking = useCookingSettings(undefined);
  const { tier, width } = useLayoutTier();
  // On its own at every width: nothing sits beside it, so from 600 it always has two columns.
  const { photoHeight, twoColumn } = recipeLayout(tier === 'expanded' ? 'medium' : tier, width, Platform.OS === 'web');
  const recipe = useQuery({
    queryKey: sourcesKey(familyId, 'recipe', ref ?? ''),
    queryFn: async () => {
      const found = parsePublicRecipe(await loadSources(client, { op: 'recipe', recipe_id: ref }, z.unknown()), config.supabaseUrl);
      if (!found) throw new Error('unavailable');
      return found;
    },
    enabled: familyId !== '' && ref !== null,
    staleTime: STALE_MS,
    retry: false,
  });
  const lists = useQuery({ queryKey: listsKey(familyId), queryFn: () => loadLists(client), enabled: familyId !== '' });
  const following = recipe.data !== undefined && followOf(lists.data ?? [], 'cocon', recipe.data.list.ref) !== undefined;
  if (state.status !== 'ready') return null;
  const back = () => (router.canGoBack() ? router.back() : router.replace('/lists/follow' as Href));
  return (
    <PublicRecipe
      data={recipe.data}
      failure={ref === null ? 'not_found' : recipe.data ? null : failureOf(recipe.error)}
      onRetry={() => void recipe.refetch()}
      layout={{ photoHeight, twoColumn }}
      cooking={cooking}
      tracker={tracker}
      online={online}
      saving={ref !== null && saving.has(ref)}
      following={following}
      onBack={back}
      onOpenList={() => router.push(`/lists/follow/cocon/${recipe.data?.list.ref ?? ''}` as Href)}
      onSave={() => {
        if (!ref) return;
        void save(ref, 'preview').then((id) => {
          if (id) router.replace(`/recipes/${id}` as Href);
        });
      }}
      onReport={() => {
        if (!ref || !recipe.data) return;
        draftRecipeReport({ id: ref, name: recipe.data.recipe.name }, recipe.data.list);
        tracker.track('public_recipe_reported', {});
        router.push('/settings/help/write?topic=problem' as Href);
      }}
    />
  );
}
