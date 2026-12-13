import { useQuery } from '@tanstack/react-query';
import { listOutgoingCalendars } from '@cocon/data';
import { useSession } from './session';

/** Spec 099: the member's own outgoing calendars (RLS: theirs only), for the list and Manage. */
export const outgoingCalendarsKey = (userId: string) => ['outgoing-calendars', userId] as const;

export function useOutgoingCalendars() {
  const { state, client } = useSession();
  const userId = state.status === 'ready' ? state.userId : '';
  return useQuery({ queryKey: outgoingCalendarsKey(userId), queryFn: () => listOutgoingCalendars(client), enabled: userId !== '' });
}
