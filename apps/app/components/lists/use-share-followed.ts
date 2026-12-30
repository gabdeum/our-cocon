import { loadFollowedRecipeLink } from '@cocon/data';
import { shareListLink } from '../../lib/list-share';
import { useSession } from '../../lib/session';
import { useToast } from '../../lib/toast';
import { strings } from '../../strings';

/** Share on a followed recipe (spec 115): it has no link of ours, so its maker's public list is sent. */
export function useShareFollowedRecipe() {
  const { client } = useSession();
  const toast = useToast();
  return async (recipeId: string) => {
    try {
      const link = await loadFollowedRecipeLink(client, recipeId);
      if (!link) toast.show({ text: strings.lists.follow.gone });
      else if ((await shareListLink(link.name, link.token)) === 'copied') toast.show({ text: strings.groceryShare.copiedBanner });
    } catch {
      toast.show({ text: strings.lists.publicList.shareFailed, tone: 'warn' });
    }
  };
}
