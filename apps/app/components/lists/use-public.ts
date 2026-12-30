import { useQuery } from '@tanstack/react-query';
import { loadPublicFollowers, type PublicFollowers } from '@cocon/data';
import { followersKey } from '../../lib/list-sources';
import { useSession } from '../../lib/session';

/** The families following each of our public lists (specs 112, 115); undefined until known, or with `enabled` off. */
export function usePublicFollowers(enabled: boolean): PublicFollowers | undefined {
  const { state, client } = useSession();
  const familyId = state.status === 'ready' ? state.family.id : null;
  const on = enabled && familyId !== null;
  const { data } = useQuery({ queryKey: followersKey(familyId ?? ''), queryFn: () => loadPublicFollowers(client), enabled: on });
  return on ? data : undefined;
}
