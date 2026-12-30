import { View } from 'react-native';
import type { SharedRecipeListResponse } from '@cocon/schemas';
import { PublicListScreen, RecipeItem, Text, useLayoutTier } from '@cocon/ui';
import { endsText } from '../../lib/grocery-share';
import { recipeMeta } from '../../lib/recipe-format';
import { strings } from '../../strings';

const v = strings.sharedList;
const tones = ['peach', 'honey', 'sage'] as const;

/**
 * A shared recipe list's public page (spec 114 FR-012, OC-SharedRecipeList): on the 106 shell, view
 * only: how many recipes, then their rows without who added them; a row opens the recipe.
 */
export function SharedRecipeList({ list, use24h, onOpen }: { list: SharedRecipeListResponse; use24h: boolean; onOpen: (recipeId: string) => void }) {
  const { tier } = useLayoutTier();
  const ends = endsText(list.expires_at, { endsToday: v.untilToday, endsOn: v.untilOn }, use24h);
  const columns = tier === 'compact' ? 1 : 2;
  const rows = Array.from({ length: Math.ceil(list.recipes.length / columns) }, (_, i) => list.recipes.slice(i * columns, i * columns + columns));
  return (
    <PublicListScreen eyebrow={v.sharedBy(list.shared_by)} tag={v.viewOnly} title={list.name} sub={strings.lists.recipes.count(list.recipes.length)} footer={v.footer(true, ends)}>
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
                    placeholderTone={tones[(i * columns + j) % tones.length]}
                    photoUri={r.photo ?? undefined}
                    onPress={() => onOpen(r.id)}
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
