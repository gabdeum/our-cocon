import { useQueryClient } from '@tanstack/react-query';
import { joinedRefusal, lendRecipes, takeBackRecipe } from '@cocon/data';
import { joinedListsKey } from '../../lib/joined-lists';
import { readOnlyRecently } from '../../lib/read-only';
import { useSession } from '../../lib/session';
import { useToast } from '../../lib/toast';
import { strings } from '../../strings';

const v = strings.sharedList;

/** Puts recipes of ours on a list another cocon shares, and takes ours off it (spec 120 FR-005). True once saved; otherwise it has said why not. */
export function useJoinedRecipes() {
  const { state, client, tracker } = useSession();
  const queryClient = useQueryClient();
  const toast = useToast();
  const familyId = state.status === 'ready' ? state.family.id : '';
  return async (joined: string, change: { add?: readonly string[]; remove?: readonly string[] }, from: 'list' | 'recipe'): Promise<boolean> => {
    const say = (text: string) => {
      toast.show({ text, tone: 'warn' });
      return false;
    };
    try {
      for (const recipe of change.remove ?? []) await takeBackRecipe(client, joined, recipe);
      if (change.add?.length) {
        const added = await lendRecipes(client, joined, change.add);
        if (added === null) return say(strings.lists.recipes.full);
        if (added > 0) tracker.track('shared_list_recipes_added', { count: added, from });
      }
      return true;
    } catch (error) {
      // Our own plan ended: the paywall is already up (lib/read-only.ts).
      if (readOnlyRecently()) return false;
      const why = joinedRefusal(error);
      return say(why === 'not_shared' ? v.editNotShared : why === 'read_only' ? v.editReadOnly : why === 'too_many' ? v.editTooMany : why === 'list_full' ? strings.lists.recipes.full : strings.lists.recipes.saveFailed);
    } finally {
      void queryClient.invalidateQueries({ queryKey: joinedListsKey(familyId) });
    }
  };
}
