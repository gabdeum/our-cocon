import { BottomSheet, ListGroup, ListRow } from '@cocon/ui';
import { ONLY_OURS, type RecipeListChoice } from '../../lib/recipe-lists';
import { strings } from '../../strings';

const t = strings.lists.recipes;

/**
 * Show recipes from (spec 114 FR-010, OC-RecipesListPicker): every recipe, only ours once the family
 * follows a recipe list (spec 115 FR-010), or one list's. A tap picks and closes.
 */
export function PickListSheet({ lists, total, ours, picked, onPick, onClose }: { lists: readonly RecipeListChoice[]; total: number; /** How many are the family's own; undefined without a followed list. */ ours?: number; picked: string | null; onPick: (id: string | null) => void; onClose: () => void }) {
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
        {ours === undefined ? null : (
          <ListRow title={t.ours} sub={t.count(ours)} leading={{ kind: 'icon', icon: 'home' }} trailing={picked === ONLY_OURS ? { kind: 'check' } : undefined} option onPress={() => onPick(ONLY_OURS)} />
        )}
        {lists.map((l, i) => (
          <ListRow
            key={l.id}
            title={l.name}
            sub={[l.maker, t.count(l.recipeIds.size)].filter(Boolean).join(strings.lists.join)}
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
