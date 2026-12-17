import { useRecipeSheet } from '../../lib/use-recipe-sheet';
import { ConvertSheet } from './ConvertSheet';
import { ScaleSheet } from './ScaleSheet';

/**
 * Spec 013: Scale by an ingredient. The sheet of /recipes/[id]/scale, and the page that takes
 * cooking mode's options' place (sheet to sheet). `onClose(saved)`: saved once the choice is written.
 */
export function ScalePanel({ recipeId, onClose }: { recipeId?: string; onClose: (saved: boolean) => void }) {
  const { recipe, choices, cooking, tracker, save } = useRecipeSheet(recipeId);
  if (!recipe || !choices) return null;
  return (
    <ScaleSheet
      recipe={recipe}
      choices={choices}
      settings={cooking}
      tracker={tracker}
      onApply={(scaledBy) => void save({ ...choices, scaledBy }).then(() => onClose(true))}
      onClose={() => onClose(false)}
    />
  );
}

/** Spec 013: the unit converter. The sheet of /recipes/[id]/convert, and a page in cooking mode's options' place. */
export function ConvertPanel({ recipeId, onClose }: { recipeId?: string; onClose: () => void }) {
  const { recipe, choices, tracker } = useRecipeSheet(recipeId);
  if (!recipe || !choices) return null;
  return <ConvertSheet recipe={recipe} choices={choices} tracker={tracker} onClose={onClose} />;
}
