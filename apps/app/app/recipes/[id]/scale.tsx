import { router } from 'expo-router';
import { ScalePanel } from '../../../components/recipes/RecipeSheetPanels';

/** /recipes/[id]/scale (spec 013): Scale by an ingredient, a sheet over the recipe page. */
export default function ScaleRoute() {
  return <ScalePanel onClose={() => router.back()} />;
}
