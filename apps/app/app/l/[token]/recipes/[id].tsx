import { useLocalSearchParams } from 'expo-router';
import { SharedRecipePage } from '../../../../components/shared/SharedRecipePage';

/** /l/[token]/recipes/[id] (spec 114 FR-012): a recipe of a shared recipe list, as its own link shows it. */
export default function SharedListRecipeRoute() {
  const { token = '', id = '' } = useLocalSearchParams<{ token: string; id: string }>();
  return <SharedRecipePage key={id} token={token} listRecipe={id} />;
}
