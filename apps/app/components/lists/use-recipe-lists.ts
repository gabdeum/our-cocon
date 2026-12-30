import { useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { changeListRecipes, isListFull, loadListRecipes, loadLists } from '@cocon/data';
import { listsKey } from '../../lib/lists';
import { listRecipesKey, recipeListChoices, type RecipeListChoice } from '../../lib/recipe-lists';
import { loadRecipeList, recipeListKey } from '../../lib/recipes';
import { useRecipePhotoUrls } from '../../lib/recipe-photo';
import { useSession } from '../../lib/session';
import { useToast } from '../../lib/toast';
import { strings } from '../../strings';

const t = strings.lists.recipes;

/** The family's recipes with their photos, from the Recipes tab's own query (spec 114 FR-004). */
export function useFamilyRecipes(enabled = true) {
  const { state, client } = useSession();
  const familyId = state.status === 'ready' ? state.family.id : null;
  const list = useQuery({ queryKey: recipeListKey(familyId ?? ''), queryFn: () => loadRecipeList(client), enabled: enabled && familyId !== null });
  const photoUrls = useRecipePhotoUrls(client, familyId, list.data?.map((r) => r.photo_path) ?? []);
  // Ours to put in lists and change (spec 115): not the ones a followed list brings.
  const own = useMemo(() => list.data?.filter((r) => !r.followed_from), [list.data]);
  return { recipes: list.data, own, photoUrls, failed: list.isError && list.data === undefined, onRetry: () => void list.refetch() };
}

/** Which recipes are in which list, for the whole family. */
export function useListRecipes(enabled = true) {
  const { state, client } = useSession();
  const familyId = state.status === 'ready' ? state.family.id : null;
  return useQuery({ queryKey: listRecipesKey(familyId ?? ''), queryFn: () => loadListRecipes(client), enabled: enabled && familyId !== null });
}

/**
 * The family's recipe lists with what's in them, for the Lists pill and a recipe's chip. Undefined
 * until it's known; empty without a recipe list, and then nothing more is read (SC-005).
 */
export function useRecipeListChoices(enabled = true): RecipeListChoice[] | undefined {
  const { state, client } = useSession();
  const familyId = state.status === 'ready' ? state.family.id : null;
  const lists = useQuery({ queryKey: listsKey(familyId ?? ''), queryFn: () => loadLists(client), enabled: enabled && familyId !== null });
  const has = (lists.data ?? []).some((l) => l.type === 'recipe');
  const rows = useListRecipes(enabled && has);
  const { recipes } = useFamilyRecipes(enabled && has);
  return useMemo(() => {
    if (!lists.data) return undefined;
    if (!has) return [];
    return rows.data && recipes ? recipeListChoices(lists.data, rows.data, recipes) : undefined;
  }, [lists.data, has, rows.data, recipes]);
}

/** Puts recipes in a list and takes others out. True once saved; otherwise it has said why not. */
export function useChangeListRecipes() {
  const { state, client } = useSession();
  const queryClient = useQueryClient();
  const toast = useToast();
  const familyId = state.status === 'ready' ? state.family.id : '';
  return async (listId: string, change: { add?: readonly string[]; remove?: readonly string[] }): Promise<boolean> => {
    try {
      await changeListRecipes(client, listId, change);
    } catch (error) {
      toast.show({ text: isListFull(error) ? t.full : t.saveFailed, tone: 'warn' });
      return false;
    }
    void queryClient.invalidateQueries({ queryKey: listRecipesKey(familyId) });
    return true;
  };
}
