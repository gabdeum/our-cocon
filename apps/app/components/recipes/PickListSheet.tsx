import { BottomSheet, ListGroup, ListRow } from '@cocon/ui';
import type { RecipeListChoice } from '../../lib/recipe-lists';
import { strings } from '../../strings';

const t = strings.lists.recipes;

/** Show recipes from (spec 114 FR-010, OC-RecipesListPicker): every recipe, or one list's. A tap picks and closes. */
export function PickListSheet({ lists, total, picked, onPick, onClose }: { lists: readonly RecipeListChoice[]; total: number; picked: string | null; onPick: (id: string | null) => void; onClose: () => void }) {
  return (
    <BottomSheet visible title={t.showFrom} closeLabel={strings.lists.menu.close} closeButton onClose={onClose}>
      <ListGroup>
        <ListRow
          title={t.all}
          sub={t.count(total)}
          leading={{ kind: 'list', list: 'recipe' }}
          trailing={picked === null ? { kind: 'check' } : undefined}
          option
          onPress={() => onPick(null)}
          last={lists.length === 0}
        />
        {lists.map((l, i) => (
          <ListRow
            key={l.id}
            title={l.name}
            sub={t.count(l.recipeIds.size)}
            leading={{ kind: 'list', list: 'recipe' }}
            trailing={picked === l.id ? { kind: 'check' } : undefined}
            option
            onPress={() => onPick(l.id)}
            last={i === lists.length - 1}
          />
        ))}
      </ListGroup>
    </BottomSheet>
  );
}
