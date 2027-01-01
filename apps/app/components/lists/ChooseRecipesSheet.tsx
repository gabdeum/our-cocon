import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { LIST_RECIPES_MAX } from '@cocon/schemas';
import type { RecipeListItem } from '@cocon/data';
import { BottomSheet, Button, Card, Link, ListGroup, ListRow, SearchField, SettingRow, Text } from '@cocon/ui';
import { searchedRecipes, toggleAll } from '../../lib/recipe-lists';
import { formatTotalTime } from '../../lib/recipe-format';
import type { PhotoUrls } from '../../lib/recipe-photo';
import { useToast } from '../../lib/toast';
import { strings } from '../../strings';

const t = strings.lists.recipes;

export interface ChooseRecipesSheetProps {
  listName: string;
  /** "Choose recipes", unless said otherwise. */
  title?: string;
  /** Undefined while the first load runs. */
  recipes: readonly RecipeListItem[] | undefined;
  photoUrls: PhotoUrls;
  failed?: boolean;
  onRetry?: () => void;
  picked: ReadonlySet<string>;
  onPick: (picked: ReadonlySet<string>) => void;
  /** "Next" in New list, "Save" from the list's own page. */
  action: string;
  onAction: () => void;
  busy?: boolean;
  /** Something was ticked or unticked: a tap beside the sheet doesn't lose it. */
  dirty?: boolean;
  online: boolean;
  onClose: () => void;
}

/** "1 h 10 · Serves 6": enough to know a recipe by, on its row. */
const rowMeta = (r: RecipeListItem) => [r.total_minutes ? formatTotalTime(r.total_minutes) : null, strings.recipe.serves(r.serves)].filter(Boolean).join(strings.lists.join);

/**
 * Choose recipes (spec 114 FR-004, OC-RecipeListChoose): the family's recipes with a tick each, a
 * search, and one button for all of those shown.
 */
export function ChooseRecipesSheet({ listName, title = t.choose, recipes, photoUrls, failed, onRetry, picked, onPick, action, onAction, busy = false, dirty = false, online, onClose }: ChooseRecipesSheetProps) {
  const toast = useToast();
  const [query, setQuery] = useState('');
  const shown = useMemo(() => searchedRecipes(recipes ?? [], query), [recipes, query]);
  const total = recipes?.length ?? 0;
  const count = (recipes ?? []).filter((r) => picked.has(r.id)).length;
  const every = toggleAll(picked, shown);

  const toggle = (id: string) => {
    const next = new Set(picked);
    if (!next.delete(id)) next.add(id);
    onPick(next);
  };

  return (
    <BottomSheet
      visible
      kind="flow"
      title={title}
      lead={listName}
      onClose={onClose}
      closeLabel={strings.lists.menu.close}
      dirty={dirty}
      footer={
        <Button
          label={action}
          variant="olive"
          block
          busy={busy}
          onPress={() => {
            if (count > LIST_RECIPES_MAX) return toast.show({ text: t.full, tone: 'warn' });
            onAction();
          }}
          disabled={!online || busy || recipes === undefined}
        />
      }
    >
      {recipes === undefined ? (
        failed ? (
          <View className="gap-12">
            <Text color="ink-muted">{t.loadFailed}</Text>
            <Button label={strings.recipes.retry} variant="soft" size="sm" icon="retry" onPress={onRetry} />
          </View>
        ) : (
          <View role="progressbar" aria-label={strings.recipes.loading} aria-busy className="h-control-md" />
        )
      ) : total === 0 ? (
        <Text color="ink-muted">{t.noneYet}</Text>
      ) : (
        <>
          <SearchField
            label={strings.recipes.searchLabel}
            placeholder={strings.recipes.searchPlaceholder}
            value={query}
            onChangeText={setQuery}
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
          />
          <View className="gap-4">
            <View className="min-h-control-md flex-row items-center gap-12">
              <Text size={15} weight="800" color="ink-muted" className="min-w-0 flex-1" aria-live="polite">
                {count === total ? t.allSelected(total) : t.selected(count, total)}
              </Text>
              {shown.length > 0 ? <Link label={every.all ? t.deselectAll : t.selectAll} underline weight="900" onPress={() => onPick(every.next)} /> : null}
            </View>
            {shown.length === 0 ? (
              <Text color="ink-muted">{t.noMatch(query.trim())}</Text>
            ) : (
              <ListGroup>
                {shown.map((r, i) => (
                  <ListRow
                    key={r.id}
                    title={r.name}
                    sub={rowMeta(r)}
                    leading={{ kind: 'checkbox', checked: picked.has(r.id), photo: { uri: r.photo_path ? photoUrls[r.photo_path] : undefined } }}
                    onPress={() => toggle(r.id)}
                    last={i === shown.length - 1}
                  />
                ))}
              </ListGroup>
            )}
          </View>
        </>
      )}
    </BottomSheet>
  );
}

/**
 * Add new recipes automatically (FR-005, FR-008): New list's last step and List settings. `isPublic`:
 * the recipes that join will be public too (spec 115).
 */
export function AutoAddCard({ value, isPublic, onChange, disabled }: { value: boolean; isPublic?: boolean; onChange: (on: boolean) => void; disabled?: boolean }) {
  return (
    <Card>
      <SettingRow label={t.auto} hint={isPublic ? `${t.autoHint} ${strings.lists.publicList.autoAddHint}` : t.autoHint} value={value} onValueChange={onChange} disabled={disabled} last />
    </Card>
  );
}
