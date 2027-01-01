import { useMemo } from 'react';
import { createTracker } from '@cocon/schemas';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { PublicListFrameProvider } from '@cocon/ui';
import { useJoinedLists } from '../../../../../components/lists/use-lists';
import { SharedRecipe } from '../../../../../components/shared/SharedRecipe';
import { SharedRecipePage } from '../../../../../components/shared/SharedRecipePage';
import { anonymousTracker } from '../../../../../lib/tracker';
import { strings } from '../../../../../strings';

const silent = createTracker(null);

/** /lists/joined/[id]/recipes/[recipe] (spec 120): a recipe of a list another cocon shares, as the list's link shows it. */
export default function JoinedListRecipeRoute() {
  const { id = '', recipe = '' } = useLocalSearchParams<{ id: string; recipe: string }>();
  const lists = useJoinedLists();
  const token = lists.data?.find((j) => j.id === id)?.token;
  const frame = useMemo(
    () => ({
      topBar: {
        back: { label: strings.sharedList.backToList, onPress: () => (router.canGoBack() ? router.back() : router.replace(`/lists/joined/${id}` as Href)) },
      },
    }),
    [id],
  );
  return (
    <PublicListFrameProvider value={frame}>
      {token ? (
        <SharedRecipePage key={recipe} token={token} listRecipe={recipe} />
      ) : (
        <SharedRecipe load={lists.data ? { kind: 'not_shared' } : lists.isError ? 'failed' : undefined} token="" tracker={anonymousTracker} timerTracker={silent} onRetry={() => void lists.refetch()} onSave={() => undefined} />
      )}
    </PublicListFrameProvider>
  );
}
