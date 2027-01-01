import { useMemo, useState } from 'react';
import { router, type Href } from 'expo-router';
import { recipesOfList, type StoredList } from '@cocon/data';
import { pickChanges } from '../../lib/recipe-lists';
import { useOnline } from '../../lib/online';
import { useSession } from '../../lib/session';
import { strings } from '../../strings';
import { ChooseRecipesSheet } from './ChooseRecipesSheet';
import type { GuestEdit } from './GuestEditLine';
import { RecipeListPage } from './RecipeListPage';
import { useChangeListRecipes, useFamilyRecipes, useListRecipes } from './use-recipe-lists';

/** The recipe list's data: its recipes, and Choose recipes with the current ones ticked (spec 114 FR-007). */
export function RecipeListScreen({ list, followers, guestEdit, onBack, onSettings, onShare }: { list: StoredList; followers?: number; guestEdit?: GuestEdit | null; onBack?: () => void; onSettings: () => void; onShare?: () => void }) {
  const { state, tracker } = useSession();
  const online = useOnline();
  const family = useFamilyRecipes();
  const rows = useListRecipes();
  const save = useChangeListRecipes();
  const recipes = useMemo(() => (rows.data && family.recipes ? recipesOfList(list.id, rows.data, family.recipes) : undefined), [rows.data, family.recipes, list.id]);
  // Ours, and those other cocons put on it (spec 120), which can only be taken off.
  const choices = useMemo(() => family.own && [...(recipes ?? []).filter((r) => r.followed_from), ...family.own], [recipes, family.own]);
  // Choose recipes: what was in the list when it opened, and what's ticked now.
  const [choosing, setChoosing] = useState<{ before: ReadonlySet<string>; now: ReadonlySet<string> } | null>(null);
  const [saving, setSaving] = useState(false);

  const done = async () => {
    if (!choosing || saving) return;
    const change = pickChanges(choosing.before, choosing.now);
    if (change.add.length + change.remove.length > 0) {
      setSaving(true);
      const ok = await save(list.id, change);
      setSaving(false);
      // The ticks stay for another try.
      if (!ok) return;
      const total = choices?.length ?? 0;
      const count = (choices ?? []).filter((r) => choosing.now.has(r.id)).length;
      tracker.track('recipe_list_filled', { count, all: total > 0 && count === total, auto_add: list.auto_add, from: 'list' });
    }
    setChoosing(null);
  };

  return (
    <>
      <RecipeListPage
        list={list}
        followers={followers}
        guestEdit={guestEdit}
        recipes={recipes}
        photoUrls={family.photoUrls}
        members={state.status === 'ready' ? state.members : []}
        failed={family.failed || (rows.isError && rows.data === undefined)}
        onRetry={() => {
          family.onRetry();
          void rows.refetch();
        }}
        tracker={tracker}
        online={online}
        onBack={onBack}
        onShare={onShare}
        onSettings={onSettings}
        onOpen={(id) => router.push(`/recipes/${id}` as Href)}
        onChoose={() => {
          const current = new Set((recipes ?? []).map((r) => r.id));
          setChoosing({ before: current, now: current });
        }}
      />
      {choosing ? (
        <ChooseRecipesSheet
          listName={list.name}
          recipes={choices}
          photoUrls={family.photoUrls}
          picked={choosing.now}
          onPick={(now) => setChoosing((s) => (s ? { ...s, now } : s))}
          action={strings.lists.recipes.save}
          onAction={() => void done()}
          busy={saving}
          dirty={choosing.now !== choosing.before}
          online={online}
          onClose={() => setChoosing(null)}
        />
      ) : null}
    </>
  );
}
