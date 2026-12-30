import { useMemo } from 'react';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { z } from 'zod';
import { useSavePublicRecipe } from '../../../components/lists/use-follow';
import { useFamilyRecipes } from '../../../components/lists/use-recipe-lists';
import { PublicRecipeScreen } from '../../../components/recipes/PublicRecipeScreen';
import { ourRecipes } from '../../../lib/list-sources';

/**
 * /recipes/more/[ref] (spec 115 FR-009, spec 116 FR-007): another family's recipe, by its id there,
 * before saving it. `?from=`: where it was opened from in More recipes; a list otherwise.
 */
export default function PublicRecipeRoute() {
  const params = useLocalSearchParams<{ ref: string; from?: string }>();
  const ref = z.uuid().safeParse(params.ref).data ?? null;
  const { save, saving } = useSavePublicRecipe();
  const { recipes } = useFamilyRecipes();
  const ours = useMemo(() => ourRecipes(recipes ?? []), [recipes]);
  return (
    <PublicRecipeScreen
      recipeRef={ref}
      from={params.from === 'popular' || params.from === 'search' ? params.from : 'list'}
      saving={ref !== null && saving.has(ref)}
      ours={ref === null ? undefined : ours.get(ref)}
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/recipes/more' as Href))}
      onSave={(id) => void save(id, 'preview').then((mine) => mine && router.replace(`/recipes/${mine}` as Href))}
    />
  );
}
