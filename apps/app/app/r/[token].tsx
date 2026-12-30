import { useLocalSearchParams } from 'expo-router';
import { SharedRecipePage } from '../../components/shared/SharedRecipePage';

/** /r/[token] (spec 019): a shared recipe, view only, for anyone with the link. */
export default function SharedRoute() {
  const { token = '' } = useLocalSearchParams<{ token: string }>();
  return <SharedRecipePage token={token} />;
}
