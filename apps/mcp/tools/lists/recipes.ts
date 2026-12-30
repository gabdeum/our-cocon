import { z } from 'zod';
import { changeListRecipes, isListFull, loadBriefList, loadListRecipes, loadRecipeList, recipesOfList, type RecipeListItem } from '@cocon/data';
import { defineTool, ToolError, type ToolContext } from '../../src/tools.js';
import { recipeLink } from '../recipes/shared.js';
import { findList, listLink, ListRef } from './shared.js';

// Spec 114 FR-013: a recipe list's recipes. The list never owns a recipe: taking one out deletes nothing.

/** One call adds or takes out at most this many. */
export const LIST_RECIPES_AT_ONCE = 50;

export const RecipeId = z.uuid({ error: 'Use recipe ids from search_recipes.' });

const RecipeIds = z
  .array(RecipeId)
  .min(1)
  .max(LIST_RECIPES_AT_ONCE, `Send up to ${LIST_RECIPES_AT_ONCE} recipes at once; send the rest in another call.`)
  .describe('The recipes’ ids, from search_recipes.');

/** A recipe as a list shows it: enough to talk about it; get_recipe reads the rest. */
export const listedRecipe = (ctx: Pick<ToolContext, 'appUrl'>, r: Pick<RecipeListItem, 'id' | 'name' | 'total_minutes' | 'serves'>) => ({
  id: r.id,
  name: r.name,
  total_minutes: r.total_minutes,
  serves: r.serves,
  link: recipeLink(ctx, r.id),
});

/** The list's recipes, last added first; one in Recently deleted isn't there. */
export async function recipesIn(ctx: Pick<ToolContext, 'db'>, listId: string): Promise<RecipeListItem[]> {
  const [rows, recipes] = await Promise.all([loadListRecipes(ctx.db, listId), loadRecipeList(ctx.db)]);
  return recipesOfList(listId, rows, recipes);
}

/** The database's refusal of a full list, in words the assistant can pass on. */
export function asListError(error: unknown): unknown {
  return isListFull(error) ? new ToolError('A list can hold up to 500 recipes, and this would go over. Nothing was changed.') : error;
}

/** Which of the ids are the family's recipes, and which aren't (deleted, or not an id from search_recipes). */
export function knownRecipes(recipes: readonly { id: string }[], ids: readonly string[]): { known: string[]; missing: string[] } {
  const mine = new Set(recipes.map((r) => r.id));
  const once = [...new Set(ids)];
  return { known: once.filter((id) => mine.has(id)), missing: once.filter((id) => !mine.has(id)) };
}

const missingNote = 'Those recipes aren’t there any more, or aren’t this family’s. Use search_recipes for their ids.';

async function change(ctx: ToolContext, ref: string, ids: readonly string[], add: boolean) {
  const list = await findList(ctx, ref, 'recipe');
  const [rows, recipes] = await Promise.all([loadListRecipes(ctx.db, list.id), loadRecipeList(ctx.db)]);
  const { known, missing } = knownRecipes(recipes, ids);
  const inList = new Set(rows.map((r) => r.recipe_id));
  const changing = known.filter((id) => inList.has(id) !== add);
  const names = (wanted: readonly string[]) => recipes.filter((r) => wanted.includes(r.id)).map((r) => ({ id: r.id, name: r.name }));
  if (changing.length > 0) {
    try {
      await changeListRecipes(ctx.db, list.id, add ? { add: changing } : { remove: changing });
    } catch (error) {
      if (!(await loadBriefList(ctx.db, list.id))) throw new ToolError('That list isn’t there any more. Use list_lists to find it.');
      throw asListError(error);
    }
  }
  const same = known.filter((id) => !changing.includes(id));
  return {
    list: { id: list.id, name: list.name, link: listLink(ctx, list.id) },
    [add ? 'added' : 'removed']: names(changing),
    ...(same.length > 0 ? { [add ? 'already_in_the_list' : 'not_in_the_list']: names(same) } : {}),
    ...(missing.length > 0 ? { not_found: missing, note: missingNote } : {}),
  };
}

export const addRecipesToListTool = defineTool({
  name: 'add_recipes_to_list',
  title: 'Add recipes to a list',
  access: 'write',
  needs: 'lists',
  description: [
    'Put some of the family’s recipes in one of their recipe lists ("Weeknight dinners"), up to 50 at once. Find their ids with search_recipes. A recipe can be in several lists; one that’s already there is left as it is.',
    'It shows straight away in the app as added via you, and the family can undo it.',
  ].join('\n'),
  input: z.strictObject({ list_id: ListRef, recipe_ids: RecipeIds }),
  run: (args, ctx) => change(ctx, args.list_id, args.recipe_ids, true),
});

export const removeRecipesFromListTool = defineTool({
  name: 'remove_recipes_from_list',
  title: 'Take recipes out of a list',
  access: 'write',
  needs: 'lists',
  description:
    'Take recipes out of a recipe list, up to 50 at once. The recipes themselves stay with the family: only delete_recipe deletes one. The family can undo it.',
  input: z.strictObject({ list_id: ListRef, recipe_ids: RecipeIds }),
  run: (args, ctx) => change(ctx, args.list_id, args.recipe_ids, false),
});
