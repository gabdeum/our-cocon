import { useSyncExternalStore } from 'react';
import { recipesOfList, searchRecipes, type ListRecipe, type RecipeListItem } from '@cocon/data';
import { strings } from '../strings';

const t = strings.lists.recipes;

// Spec 114: recipe lists. Which recipes are in which list is read once for the whole family; a live
// change to the `list_recipes` table refetches it (lib/sync.tsx).

export const listRecipesKey = (familyId: string) => ['list_recipes', familyId] as const;

/** A family's recipe list, as the Lists pill and Add to a list show it. */
export interface RecipeListChoice {
  id: string;
  name: string;
  /** Spec 115: the list is another family's, by this maker; null for the family's own. */
  maker: string | null;
  /** The recipes in it the family can read (one in Recently deleted isn't). */
  recipeIds: ReadonlySet<string>;
}

/** Each recipe list with its recipes, in the lists' own order. */
export function recipeListChoices(lists: readonly { id: string; name: string; type: string; follows_maker: string | null }[], rows: readonly ListRecipe[], recipes: readonly { id: string }[]): RecipeListChoice[] {
  return lists.filter((l) => l.type === 'recipe').map((l) => ({ id: l.id, name: l.name, maker: l.follows_maker, recipeIds: new Set(recipesOfList(l.id, rows, recipes).map((r) => r.id)) }));
}

// --- FR-004: Choose recipes ----------------------------------------------------------------------

/** What the sheet's one button does: acts on the recipes shown, "Deselect all" once they're all ticked. */
export function toggleAll(picked: ReadonlySet<string>, shown: readonly { id: string }[]): { all: boolean; next: ReadonlySet<string> } {
  const all = shown.length > 0 && shown.every((r) => picked.has(r.id));
  const next = new Set(picked);
  for (const r of shown) {
    if (all) next.delete(r.id);
    else next.add(r.id);
  }
  return { all, next };
}

/** What Save sends: only what this sheet changed, so a recipe someone else added meanwhile stays. */
export function pickChanges(before: ReadonlySet<string>, after: ReadonlySet<string>): { add: string[]; remove: string[] } {
  return { add: [...after].filter((id) => !before.has(id)), remove: [...before].filter((id) => !after.has(id)) };
}

/** The recipes the sheet and the list's page show for a search. */
export const searchedRecipes = (recipes: readonly RecipeListItem[], query: string) => (query.trim() ? searchRecipes(recipes, query) : [...recipes]);

/** FR-012: Copy as text, the list's name then one recipe per line. Null when it has none. */
export function recipeListText(name: string, recipes: readonly { name: string }[]): string | null {
  return recipes.length > 0 ? `${name}\n\n${recipes.map((r) => r.name).join('\n')}` : null;
}

// --- FR-010: the list picked on the Recipes tab ----------------------------------------------------

/** "Only ours" (spec 115 FR-010), in a list's place: every recipe but the followed ones. */
export const ONLY_OURS = 'ours';

/**
 * Which list the Recipes tab shows. Kept while the person opens recipes and comes back (NC-37), per
 * person and family like the filters, and forgotten once they go to another part of the app.
 */
let picked: { scope: string | null; list: string | null } = { scope: null, list: null };
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const getPickedList = (scope: string | null) => (scope !== null && picked.scope === scope ? picked.list : null);

export function setPickedList(scope: string | null, list: string | null) {
  if (scope === null || getPickedList(scope) === list) return;
  picked = { scope, list };
  for (const listener of listeners) listener();
}

export function usePickedList(scope: string | null): string | null {
  return useSyncExternalStore(
    subscribe,
    () => getPickedList(scope),
    () => getPickedList(scope),
  );
}

/** The pages that keep the choice: Recipes and what's opened from it (a recipe, its sheets, its timers, New list from its Add to a list). */
export const keepsPickedList = (pathname: string) => /^\/(recipes|timers|lists\/new)(\/|$)/.test(pathname);

/** FR-009: which lists a recipe is in, as the chip says it. */
export function listsChipText(names: readonly string[]): { label: string; a11y?: string } {
  const [first] = names;
  if (first === undefined) return { label: t.addToList };
  return names.length === 1 ? { label: first, a11y: t.inListA11y(first) } : { label: t.inLists(names.length), a11y: t.inListsA11y(names.length) };
}
