import { useEffect, useEffectEvent } from 'react';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { FollowKind, ListSource, ListSourceRef } from '@cocon/schemas';
import { useLayoutTier } from '@cocon/ui';
import { FollowScreen } from '../../../components/lists/FollowScreen';
import { useSession } from '../../../lib/session';

/**
 * /lists/follow (spec 112 FR-003): Lists to follow. From 960 the open list sits beside it, on this
 * same route (`?source=&ref=`), so the search stays as it was. `?from=`: where it was opened from; `?kind=`: the
 * chip it opens on (spec 115).
 */
export default function FollowListsRoute() {
  const params = useLocalSearchParams<{ from?: string; kind?: string; source?: string; ref?: string }>();
  const { tracker } = useSession();
  const { tier } = useLayoutTier();
  const kind = FollowKind.safeParse(params.kind).data ?? 'all';
  const opened = useEffectEvent(() => tracker.track('follow_lists_opened', { from: params.from === 'new_list' ? 'new_list' : 'lists_row', kind }));
  useEffect(() => opened(), []);
  const source = ListSource.safeParse(params.source).data;
  const ref = ListSourceRef.safeParse(params.ref).data;
  const split = tier === 'expanded';
  return (
    <FollowScreen
      initialKind={kind}
      selected={split && source && ref ? { source, ref } : null}
      onSelect={(l) => (split ? router.setParams({ source: l.source, ref: l.ref }) : router.push(`/lists/follow/${l.source}/${l.ref}` as Href))}
    />
  );
}
