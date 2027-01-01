import { useEffect, useEffectEvent } from 'react';
import { Platform } from 'react-native';
import { router, type Href } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { loadLists } from '@cocon/data';
import { parsePublicRecipe, type EventProps } from '@cocon/schemas';
import { theme, useLayoutTier } from '@cocon/ui';
import { draftRecipeReport, failureOf, followOf, loadSources, sourcesKey, type OurRecipe } from '../../lib/list-sources';
import { listsKey } from '../../lib/lists';
import { useOnline } from '../../lib/online';
import { recipeLayout } from '../../lib/recipe-layout';
import { useCookingSettings } from '../../lib/recipe-settings';
import { useSession } from '../../lib/session';
import { config } from '../../lib/tracker';
import { PublicRecipe } from './PublicRecipe';

/** The photo links last an hour: a page opened again later asks for new ones. */
const STALE_MS = 30 * 60_000;

export type ViewedFrom = EventProps<'public_recipe_viewed'>['from'];

export interface PublicRecipeScreenProps {
  /** Its id there; null: a link that isn't one. */
  recipeRef: string | null;
  /** Where it was opened from; null when it shows beside the column by itself, which isn't counted. */
  from: ViewedFrom | null;
  /** Saves it (`useSavePublicRecipe`). */
  onSave: (ref: string) => void;
  saving: boolean;
  /** Ours, once the family has saved it: the page then opens that one. */
  ours: OurRecipe | undefined;
  /** Left out beside the More recipes column. */
  onBack?: () => void;
}

/** Another family's recipe with its data: its own page (spec 115 FR-009), or beside More recipes (spec 116 FR-009). */
export function PublicRecipeScreen({ recipeRef: ref, from, onSave, saving, ours, onBack }: PublicRecipeScreenProps) {
  const { state, client, tracker } = useSession();
  const online = useOnline();
  const familyId = state.status === 'ready' ? state.family.id : '';
  const cooking = useCookingSettings(undefined);
  const { tier, width } = useLayoutTier();
  const web = Platform.OS === 'web';
  // On its own nothing sits beside it at any width, so from 600 it always has two columns.
  const { photoHeight, twoColumn } = onBack ? recipeLayout(tier === 'expanded' ? 'medium' : tier, width, web) : recipeLayout(tier, width, web, theme.layout.followList);
  const recipe = useQuery({
    queryKey: sourcesKey(familyId, 'recipe', ref ?? ''),
    queryFn: async () => {
      const found = parsePublicRecipe(await loadSources(client, { op: 'recipe', recipe_id: ref }, z.unknown()), config.supabaseUrl);
      if (!found) throw new Error('unavailable');
      return found;
    },
    enabled: familyId !== '' && ref !== null,
    staleTime: STALE_MS,
    retry: false,
  });
  const loaded = recipe.data !== undefined;
  const viewed = useEffectEvent((opened: ViewedFrom) => tracker.track('public_recipe_viewed', { from: opened }));
  useEffect(() => {
    if (from && loaded) viewed(from);
  }, [from, loaded]);
  const lists = useQuery({ queryKey: listsKey(familyId), queryFn: () => loadLists(client), enabled: familyId !== '' });
  const following = recipe.data !== undefined && followOf(lists.data ?? [], 'cocon', recipe.data.list.ref) !== undefined;
  if (state.status !== 'ready') return null;
  return (
    <PublicRecipe
      data={recipe.data}
      failure={ref === null ? 'not_found' : recipe.data ? null : failureOf(recipe.error)}
      onRetry={() => void recipe.refetch()}
      layout={{ photoHeight, twoColumn }}
      cooking={cooking}
      tracker={tracker}
      online={online}
      saving={saving}
      following={following}
      onBack={onBack}
      onOpenList={() => router.push(`/lists/follow/cocon/${recipe.data?.list.ref ?? ''}?kind=recipe` as Href)}
      onSave={() => ref && onSave(ref)}
      onOpenOurs={ours?.saved ? () => router.push(`/recipes/${ours.id}` as Href) : undefined}
      onReport={() => {
        if (!ref || !recipe.data) return;
        draftRecipeReport({ id: ref, name: recipe.data.recipe.name }, recipe.data.list);
        tracker.track('public_recipe_reported', {});
        router.push('/settings/help/write?topic=problem' as Href);
      }}
    />
  );
}
