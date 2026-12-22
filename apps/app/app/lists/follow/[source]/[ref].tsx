import { Redirect, router, useLocalSearchParams, type Href } from 'expo-router';
import { isSourceRef, ListSource, ListSourceRef } from '@cocon/schemas';
import { FollowScreen } from '../../../../components/lists/FollowScreen';

/** /lists/follow/[source]/[ref] (spec 112 FR-005): a list before following it. */
export default function FollowListRoute() {
  const params = useLocalSearchParams<{ source: string; ref: string }>();
  const source = ListSource.safeParse(params.source).data;
  const ref = ListSourceRef.safeParse(params.ref).data;
  if (!source || !ref || !isSourceRef(source, ref)) return <Redirect href={'/lists/follow' as Href} />;
  return <FollowScreen selected={{ source, ref }} onSelect={(l) => router.setParams({ source: l.source, ref: l.ref })} />;
}
