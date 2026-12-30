import { Redirect, router, useLocalSearchParams, type Href } from 'expo-router';
import { isSourceRef, ListSource, ListSourceRef, PublicListType } from '@cocon/schemas';
import { FollowScreen, useListKind } from '../../../../components/lists/FollowScreen';

/** /lists/follow/[source]/[ref] (spec 112 FR-005): a list before following it. `?kind=`: its kind, known before it loads (spec 119). */
export default function FollowListRoute() {
  const params = useLocalSearchParams<{ source: string; ref: string; kind?: string }>();
  const source = ListSource.safeParse(params.source).data;
  const ref = ListSourceRef.safeParse(params.ref).data;
  if (!source || !ref || !isSourceRef(source, ref)) return <Redirect href={'/lists' as Href} />;
  return <FollowList source={source} listRef={ref} hint={PublicListType.safeParse(params.kind).data} />;
}

function FollowList({ source, listRef, hint }: { source: ListSource; listRef: string; hint: PublicListType | undefined }) {
  const kind = useListKind({ source, ref: listRef }, hint);
  return <FollowScreen kind={kind} selected={{ source, ref: listRef }} onSelect={(l) => router.setParams({ source: l.source, ref: l.ref, ...(kind && { kind }) })} />;
}
