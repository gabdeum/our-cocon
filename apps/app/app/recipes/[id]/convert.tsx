import { router } from 'expo-router';
import { ConvertPanel } from '../../../components/recipes/RecipeSheetPanels';

/** /recipes/[id]/convert (spec 013): the unit converter, a sheet over the recipe page. */
export default function ConvertRoute() {
  return <ConvertPanel onClose={() => router.back()} />;
}
