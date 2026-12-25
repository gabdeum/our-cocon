import { useMemo } from 'react';
import { router, type Href } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLayoutTier } from '@cocon/ui';
import { AddGroceriesSheet, type AddGroceriesApi } from '../../../components/groceries/AddGroceriesSheet';
import { addFromRecipe, recipeGroceryLines, undoAddFromRecipe } from '../../../lib/add-from-recipe';
import { groceryListKey, groceryServingsKey, loadGroceryList } from '../../../lib/groceries';
import { useFamilySettings, useMyRecipeSettings } from '../../../lib/family-settings';
import { useRecipeSheet } from '../../../lib/use-recipe-sheet';
import { useSession } from '../../../lib/session';
import { openGroceries } from '../../../lib/open-groceries';
import { whileAddingGroceries } from '../../../lib/pending-grocery-adds';

/** /recipes/[id]/add-to-groceries (spec 022): pick the recipe's ingredients for the list, a sheet over the recipe page. */
export default function AddToGroceriesRoute() {
  const { recipe, choices, cooking, tracker } = useRecipeSheet();
  const { tier } = useLayoutTier();
  const { settings } = useFamilySettings();
  // Spec 051: the member's own units.
  const units = useMyRecipeSettings().settings.units ?? settings.units;
  const { state, client } = useSession();
  const queryClient = useQueryClient();
  const familyId = state.status === 'ready' ? state.family.id : null;
  const key = groceryListKey(familyId ?? '');
  const list = useQuery({ queryKey: key, queryFn: () => loadGroceryList(client), enabled: familyId !== null });
  const view = useMemo(() => (recipe && choices ? recipeGroceryLines(recipe, choices, cooking) : null), [recipe, choices, cooking]);
  const recipeId = recipe?.id;
  const recipeName = recipe?.name ?? '';
  const photoPath = recipe?.photo_path ?? null;
  const serves = view?.serves;
  const api = useMemo<AddGroceriesApi | null>(() => {
    if (!familyId || !recipeId || serves === undefined) return null;
    const refresh = () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: groceryListKey(familyId) }),
        queryClient.invalidateQueries({ queryKey: groceryServingsKey(familyId) }),
      ]).catch(() => undefined);
    return {
      // The list shows the recipe as being added until its items are in (refetched).
      add: (picked) =>
        whileAddingGroceries({ familyId, recipeId, recipeName, photoPath, count: picked.length }, async () => {
          const added = await addFromRecipe(client, familyId, recipeId, picked, serves);
          if (added) await refresh();
          return added;
        }),
      undo: async (added) => {
        const ok = await undoAddFromRecipe(client, added);
        void refresh();
        return ok;
      },
    };
  }, [client, familyId, recipeId, recipeName, photoPath, serves, queryClient]);
  if (!recipe || !view || !api) return null;
  return (
    <AddGroceriesSheet
      recipeName={recipe.name}
      servings={view.servings}
      lines={view.lines}
      list={list.data ?? []}
      facts={recipe.facts}
      units={units}
      api={api}
      tracker={tracker}
      // Opened straight from a link there's nothing to go back to: the recipe page.
      onClose={() => (router.canGoBack() ? router.back() : router.replace(`/recipes/${recipe.id}` as Href))}
      onSeeList={() => openGroceries(tier, 'page')}
    />
  );
}
