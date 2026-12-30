import { useState, type ReactNode } from 'react';
import { router, type Href } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { loadLists, type RecipeDetail, type StoredList } from '@cocon/data';
import { Thumb } from '@cocon/ui';
import { listsKey, markListOpened } from '../../lib/lists';
import { listsChipText } from '../../lib/recipe-lists';
import { useOnline } from '../../lib/online';
import { useSession } from '../../lib/session';
import { strings } from '../../strings';
import { AddToListSheet } from '../lists/AddToListSheet';
import { useChangeListRecipes, useRecipeListChoices } from '../lists/use-recipe-lists';

const t = strings.lists.recipes;

/** The chip after the source on a recipe's page. */
export interface RecipeListsChip {
  label: string;
  a11y?: string;
  onPress: () => void;
}

interface RecipeInLists {
  chip: RecipeListsChip | undefined;
  sheet: ReactNode;
  /** A followed recipe's list, at its maker's, for a report. */
  from?: { ref: string; name: string };
}

/**
 * Spec 114 FR-009: the lists a recipe is in, and Add to a list. The chip waits until the lists are
 * known, so it never says "Add to a list" for a recipe that's in one.
 */
export function useRecipeInLists(recipe: Pick<RecipeDetail, 'id' | 'name' | 'photo_path' | 'deleted_at' | 'followed_from'> | null | undefined, photoUri: string | undefined): RecipeInLists {
  const { state, client, tracker } = useSession();
  const online = useOnline();
  const familyId = state.status === 'ready' ? state.family.id : null;
  const lists = useQuery({ queryKey: listsKey(familyId ?? ''), queryFn: () => loadLists(client), enabled: familyId !== null });
  const choices = useRecipeListChoices();
  const change = useChangeListRecipes();
  // As when the sheet opened: the sheet counts its own changes.
  const [opened, setOpened] = useState<{ recipe: string; counts: ReadonlyMap<string, number>; inLists: ReadonlySet<string> } | null>(null);

  if (!recipe || recipe.deleted_at || !choices) return { chip: undefined, sheet: null };
  // Spec 115 FR-013: a followed recipe is only in the list that brought it, which the chip opens.
  if (recipe.followed_from) {
    const brought = choices.find((c) => c.recipeIds.has(recipe.id));
    const list = lists.data?.find((l) => l.id === brought?.id);
    if (!list) return { chip: undefined, sheet: null };
    const open = () => {
      markListOpened(list.id);
      tracker.track('list_opened', { type: 'recipe', from: 'recipes' });
      router.push(`/lists/${list.id}` as Href);
    };
    return { chip: { label: list.name, a11y: strings.recipePage.other.listA11y(list.name), onPress: open }, sheet: null, from: { ref: list.follows_ref ?? '', name: list.name } };
  }
  const mine = choices.filter((c) => c.recipeIds.has(recipe.id));
  const chip: RecipeListsChip = {
    ...listsChipText(mine.map((c) => c.name)),
    onPress: () => setOpened({ recipe: recipe.id, counts: new Map(choices.map((c) => [c.id, c.recipeIds.size])), inLists: new Set(mine.map((c) => c.id)) }),
  };
  const sheet =
    opened?.recipe === recipe.id ? (
      <AddToListSheet
        title={t.addToList}
        lead={recipe.name}
        leading={<Thumb uri={photoUri} />}
        kind="recipe"
        countText={t.count}
        lists={(lists.data ?? []).filter((l): l is StoredList => l.type === 'recipe' && !l.follows_source)}
        counts={opened.counts}
        inLists={opened.inLists}
        online={online}
        onChange={async (list, add) => {
          const ok = await change(list.id, add ? { add: [recipe.id] } : { remove: [recipe.id] });
          if (ok && add) tracker.track('recipe_added_to_list', { lists: mine.filter((c) => c.id !== list.id).length + 1 });
          return ok;
        }}
        onNewList={() => {
          setOpened(null);
          router.push(`/lists/new?type=recipe&recipe=${recipe.id}` as Href);
        }}
        onClose={() => setOpened(null)}
      />
    ) : null;
  return { chip, sheet };
}
