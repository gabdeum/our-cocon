import { useState } from 'react';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { ListSource, ListType, TitleKind, TMDB_ID, type PublicGiftRow } from '@cocon/schemas';
import { addTitle, createList, createRecipeList, isListFull } from '@cocon/data';
import { NewListSheet } from '../../components/lists/NewListSheet';
import { addPublicItem } from '../../components/lists/use-follow';
import { useFamilyRecipes } from '../../components/lists/use-recipe-lists';
import { takeItem } from '../../lib/list-sources';
import { listsKey, markListOpened } from '../../lib/lists';
import { listRecipesKey } from '../../lib/recipe-lists';
import { fetchTitleDetails } from '../../lib/movies';
import { useOnline } from '../../lib/online';
import { useSession } from '../../lib/session';
import { useToast } from '../../lib/toast';
import { strings } from '../../strings';

/** `movie:123`, the title to put in the new list. */
function titleToAdd(add: string | undefined) {
  const [kind, id] = (add ?? '').split(':');
  const parsed = { kind: TitleKind.safeParse(kind).data, tmdb_id: TMDB_ID.safeParse(Number(id)).data };
  return parsed.kind && parsed.tmdb_id ? { kind: parsed.kind, tmdb_id: parsed.tmdb_id } : null;
}

/** /lists/new (spec 105 FR-007): New list, a sheet over Lists. Creating opens the new list.
 * Spec 112 FR-008: `?type=movie&add=movie:123&source=` from Add to a list, which puts that title in it.
 * Spec 114 FR-009: `?type=recipe&recipe=<id>` from a recipe's Add to a list, that recipe ticked.
 * Spec 115 FR-009: `?type=gift` from a wish list's Add to…, which left its item in memory. */
export default function NewListRoute() {
  const { state, client, tracker } = useSession();
  const queryClient = useQueryClient();
  const online = useOnline();
  const toast = useToast();
  const params = useLocalSearchParams<{ type?: string; add?: string; source?: string; recipe?: string }>();
  const add = titleToAdd(params.add);
  const [item] = useState<PublicGiftRow | null>(() => (params.type === 'gift' ? takeItem() : null));
  const recipes = useFamilyRecipes();
  if (state.status !== 'ready') return null;
  return (
    <NewListSheet
      online={online}
      initialType={ListType.safeParse(params.type).data}
      onFollow={add || item || params.recipe ? undefined : (kind) => router.replace(`/lists/follow?from=new_list&kind=${kind}` as Href)}
      onClose={() => router.back()}
      recipes={{ list: recipes.own, photoUrls: recipes.photoUrls, failed: recipes.failed, onRetry: recipes.onRetry, initial: z.uuid().safeParse(params.recipe).data }}
      onCreateRecipes={async (name, { recipeIds, autoAdd }) => {
        let id: string;
        try {
          id = await createRecipeList(client, name, recipeIds, autoAdd);
        } catch (error) {
          toast.show({ text: isListFull(error) ? strings.lists.recipes.full : strings.lists.recipes.saveFailed, tone: 'warn' });
          return false;
        }
        const total = recipes.own?.length ?? 0;
        tracker.track('list_created', { type: 'recipe', visibility: 'family' });
        tracker.track('recipe_list_filled', { count: recipeIds.length, all: total > 0 && recipeIds.length === total, auto_add: autoAdd, from: 'new_list' });
        void queryClient.invalidateQueries({ queryKey: listRecipesKey(state.family.id) });
        void queryClient.invalidateQueries({ queryKey: listsKey(state.family.id) });
        markListOpened(id);
        router.replace(`/lists/${id}` as Href);
        return true;
      }}
      onCreate={async (input, giftMode) => {
        const list = await createList(client, state.family.id, input, '', giftMode);
        tracker.track('list_created', { type: list.type, visibility: list.visibility });
        if (add && list.type === 'movie') {
          // The list is made either way: a title that couldn't be added says so.
          try {
            const found = await fetchTitleDetails(client, add);
            if (!found.ok) throw new Error(found.reason);
            await addTitle(client, list.id, found.details);
            const source = ListSource.safeParse(params.source).data;
            if (source) tracker.track('follow_title_added', { source });
          } catch {
            toast.show({ text: strings.lists.movies.search.addFailed, tone: 'warn' });
          }
          void queryClient.invalidateQueries({ queryKey: ['list_titles', state.family.id] });
        }
        if (item && list.type === 'gift') {
          await addPublicItem(client, state.family.id, list, item).catch(() => toast.show({ text: strings.lists.recipes.saveFailed, tone: 'warn' }));
          void queryClient.invalidateQueries({ queryKey: ['gifts', state.family.id] });
        }
        void queryClient.invalidateQueries({ queryKey: listsKey(state.family.id) });
        markListOpened(list.id);
        router.replace(`/lists/${list.id}` as Href);
      }}
    />
  );
}
