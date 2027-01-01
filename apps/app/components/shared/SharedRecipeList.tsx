import { View } from 'react-native';
import type { SharedListEdit, SharedRecipeListResponse } from '@cocon/schemas';
import { ActionMenu, Button, PublicListScreen, RecipeItem, Text, useLayoutTier } from '@cocon/ui';
import { endsText } from '../../lib/grocery-share';
import { recipeMeta } from '../../lib/recipe-format';
import type { SharedEditResult } from '../../lib/shared-list';
import { strings } from '../../strings';
import { useRemoveRow } from './use-remove-row';

const v = strings.sharedList;
const tones = ['peach', 'honey', 'sage'] as const;

export interface SharedRecipeListProps {
  list: SharedRecipeListResponse;
  use24h: boolean;
  onOpen: (recipeId: string) => void;
  /** One change through the link (spec 120). */
  onEdit: (edit: SharedListEdit) => Promise<SharedEditResult>;
  /** From a cocon that added the list (spec 120): its own recipes to put on it. */
  onAddRecipes?: () => void;
}

/**
 * A shared recipe list's public page (spec 114 FR-012, OC-SharedRecipeList): on the 106 shell: how many
 * recipes, then their rows, without who added them but for another cocon's ("From The Martins"); a row
 * opens the recipe. With Edit (spec 120), anyone with the link takes recipes off the list.
 */
export function SharedRecipeList({ list, use24h, onOpen, onEdit, onAddRecipes }: SharedRecipeListProps) {
  const edit = list.access === 'edit';
  const removing = useRemoveRow(onEdit);
  const { tier } = useLayoutTier();
  const ends = endsText(list.expires_at, { endsToday: v.untilToday, endsOn: v.untilOn }, use24h);
  const columns = tier === 'compact' ? 1 : 2;
  const rows = Array.from({ length: Math.ceil(list.recipes.length / columns) }, (_, i) => list.recipes.slice(i * columns, i * columns + columns));
  return (
    <PublicListScreen
      eyebrow={v.sharedBy(list.shared_by)}
      tag={edit ? v.canEdit : v.viewOnly}
      title={list.name}
      sub={strings.lists.recipes.count(list.recipes.length)}
      footer={v.footer(!edit, ends)}
      bar={edit && onAddRecipes ? <Button label={v.addRecipes} variant="olive" icon="plus" block onPress={onAddRecipes} /> : undefined}
    >
      {list.recipes.length === 0 ? (
        <Text color="ink-muted">{strings.lists.recipes.empty}</Text>
      ) : (
        <View role="list" className="gap-14">
          {rows.map((row, i) => (
            <View key={i} className="flex-row gap-14">
              {row.map((r, j) => (
                <View key={r.id} role="listitem" className="min-w-0 flex-1">
                  <RecipeItem
                    name={r.name}
                    meta={recipeMeta({ total_minutes: r.total_minutes, serves: r.serves, cuisine: null, variantCount: r.variant_count })}
                    author={r.from ? strings.recipe.from(r.from) : undefined}
                    placeholderTone={tones[(i * columns + j) % tones.length]}
                    photoUri={r.photo ?? undefined}
                    onPress={() => onOpen(r.id)}
                    trailing={
                      edit ? (
                        <ActionMenu
                          trigger="dots"
                          label={strings.lists.moreFor(r.name)}
                          closeLabel={v.closeMenu}
                          disabled={removing.busy}
                          items={[{ label: v.remove, tone: 'danger', onPress: () => void removing.remove({ op: 'recipe_remove', recipe: r.id }, { op: 'recipe_restore', recipe: r.id }) }]}
                        />
                      ) : undefined
                    }
                  />
                </View>
              ))}
              {row.length < columns ? <View className="flex-1" /> : null}
            </View>
          ))}
        </View>
      )}
    </PublicListScreen>
  );
}
