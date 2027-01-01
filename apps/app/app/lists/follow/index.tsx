import { useEffect, useEffectEvent } from 'react';
import { Redirect, router, useLocalSearchParams, type Href } from 'expo-router';
import { ListSource, ListSourceRef, PublicListType, type EventProps } from '@cocon/schemas';
import { useLayoutTier } from '@cocon/ui';
import { FollowScreen } from '../../../components/lists/FollowScreen';
import { useSession } from '../../../lib/session';

const FROM: readonly EventProps<'follow_lists_opened'>['from'][] = ['question', 'lists_row', 'new_list'];

/**
 * /lists/follow?kind= (spec 119): lists to follow of one kind; without a kind, the Lists tab (FR-007). From 960
 * the open list sits beside it, on this same route (`?source=&ref=`), so the search stays as it was. `?from=`:
 * where it was opened from.
 */
export default function FollowListsRoute() {
  const params = useLocalSearchParams<{ kind?: string }>();
  const kind = PublicListType.safeParse(params.kind).data;
  // By kind: what one kind's search found never shows under another's.
  return kind ? <FollowKindPage key={kind} kind={kind} /> : <Redirect href={'/lists' as Href} />;
}

function FollowKindPage({ kind }: { kind: PublicListType }) {
  const params = useLocalSearchParams<{ from?: string; source?: string; ref?: string }>();
  const { tracker } = useSession();
  const { tier } = useLayoutTier();
  // Not counted without a `from`: an address typed, or a list's Back to its kind's page.
  const opened = useEffectEvent(() => {
    const from = FROM.find((x) => x === params.from);
    if (from) tracker.track('follow_lists_opened', { from, kind });
  });
  useEffect(() => opened(), []);
  const source = ListSource.safeParse(params.source).data;
  const ref = ListSourceRef.safeParse(params.ref).data;
  const split = tier === 'expanded';
  return (
    <FollowScreen
      kind={kind}
      selected={split && source && ref ? { source, ref } : null}
      onSelect={(l) => (split ? router.setParams({ source: l.source, ref: l.ref }) : router.push(`/lists/follow/${l.source}/${l.ref}?kind=${kind}` as Href))}
      onDeselect={() => router.setParams({ source: undefined, ref: undefined })}
    />
  );
}
