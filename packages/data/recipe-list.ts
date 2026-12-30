import { filterRecipes, recipeMatches, searchWords, type RecipeFilters } from '@cocon/schemas';
import type { Db } from './client';

/**
 * What the recipe list needs (spec 006): each recipe's facts, its ingredient names (for search,
 * FR-004) and how many variants it has. Shared with the MCP server's search_recipes (023), so an
 * assistant finds exactly what the app's list shows for the same search and filters.
 */
export interface RecipeListItem {
  id: string;
  name: string;
  description: string | null;
  serves: number;
  total_minutes: number | null;
  cuisine: string | null;
  best_months: number[];
  photo_path: string | null;
  created_by: string | null;
  source: string;
  /** Where it comes from (spec 051 FR-015). */
  source_text: string | null;
  /** Spec 115: another family's recipe it's a read-only copy of, and who made that; null for the family's own. */
  followed_from: string | null;
  followed_maker: string | null;
  /** The other family's recipe this one was saved from. */
  saved_from: string | null;
  created_at: string;
  ingredientNames: string[];
  variantCount: number;
  /** The recipe's own steps, for a cook's "Step 3 of 6" (spec 051). */
  stepCount: number;
}

const columns =
  'id, name, description, serves, total_minutes, cuisine, best_months, photo_path, created_by, source, source_text, followed_from, followed_maker, saved_from, created_at, recipe_ingredients(name), recipe_variants(count), recipe_steps(count)';

/** The family's recipes (RLS returns only theirs), not deleted, most recently added first (decision 13). */
export async function loadRecipeList(client: Pick<Db, 'from'>): Promise<RecipeListItem[]> {
  const { data, error } = await client.from('recipes').select(columns).is('deleted_at', null).order('created_at', { ascending: false });
  if (error) throw error;
  return data.map(({ recipe_ingredients, recipe_variants, recipe_steps, ...recipe }) => ({
    ...recipe,
    ingredientNames: recipe_ingredients.map((i) => i.name),
    variantCount: recipe_variants[0]?.count ?? 0,
    stepCount: recipe_steps[0]?.count ?? 0,
  }));
}

/** The recipes matching a search, in the same order. */
export function searchRecipes<T extends Pick<RecipeListItem, 'name' | 'description' | 'ingredientNames'>>(recipes: readonly T[], query: string): T[] {
  const words = searchWords(query);
  return words.length === 0 ? [...recipes] : recipes.filter((r) => recipeMatches(r, words));
}

/** What the list shows: the search (spec 006), then the filters (spec 007). The sheet counts the same. */
export function visibleRecipes<T extends RecipeListItem>(recipes: readonly T[], query: string, filters: RecipeFilters): T[] {
  return filterRecipes(searchRecipes(recipes, query), filters);
}

/** The recipe Home's recipe card shows (spec 028 FR-005; spec 096 FR-011: "Added by {name} · {when}"). */
export interface HomeHero {
  id: string;
  name: string;
  photo_path: string | null;
  /** Who added it (an account's user id), matched to a member for their name; null once they've left. */
  created_by: string | null;
  created_at: string;
}

/**
 * FR-005: what Home's hero shows. For now the most recently added recipe that isn't deleted (032
 * L42), never a followed one (spec 115); a meal plan will put tonight's dish here later, so Home reads it only through this.
 */
export async function loadHomeHero(client: Pick<Db, 'from'>): Promise<HomeHero | null> {
  const { data, error } = await client
    .from('recipes')
    .select('id, name, photo_path, created_by, created_at')
    .is('deleted_at', null)
    .is('followed_from', null)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data;
}
