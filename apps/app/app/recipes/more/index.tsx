import { useEffect, useEffectEvent } from 'react';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { z } from 'zod';
import { useLayoutTier } from '@cocon/ui';
import { MoreRecipesScreen } from '../../../components/recipes/MoreRecipesScreen';
import { useSession } from '../../../lib/session';

/**
 * /recipes/more (spec 116): other families' recipes and recipe lists. From 960 the open recipe sits
 * beside it, on this same route (`?ref=`), so the search stays as it was. `?from=no_match`: opened
 * from a search in our recipes that found nothing (its words come in memory, never in the address).
 */
export default function MoreRecipesRoute() {
  const params = useLocalSearchParams<{ from?: string; ref?: string }>();
  const { tracker } = useSession();
  const { tier } = useLayoutTier();
  const split = tier === 'expanded';
  const opened = useEffectEvent(() => tracker.track('more_recipes_opened', { from: params.from === 'no_match' ? 'no_match' : 'button' }));
  useEffect(() => opened(), []);
  return (
    <MoreRecipesScreen
      selected={split ? (z.uuid().safeParse(params.ref).data ?? null) : null}
      onSelect={(ref, from) => (split ? router.setParams({ ref }) : router.push(`/recipes/more/${ref}?from=${from}` as Href))}
    />
  );
}
