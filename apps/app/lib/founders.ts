import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { strings } from '../strings';
import { useSession } from './session';
import { useToast } from './toast';

const t = strings.founders;
/** Spec 080 FR-004: places left is read again at most every 5 minutes. */
const PLACES_STALE_MS = 5 * 60 * 1000;
export const foundersPlacesKey = ['founders', 'placesLeft'] as const;

/** Places left in the Founders' circle, asked for only while `enabled`. */
export function useFoundersPlaces(enabled: boolean) {
  const { api } = useSession();
  return useQuery({
    queryKey: foundersPlacesKey,
    queryFn: async () => {
      const result = await api.foundersPlacesLeft();
      if (!result.ok) throw new Error(result.error);
      return result.data;
    },
    enabled,
    staleTime: PLACES_STALE_MS,
  });
}

/**
 * Joining from the invite or from Plan (spec 080 FR-003, FR-007). `close` runs once the sheet has
 * nothing more to offer: they joined, or someone took the last place. Any other failure keeps it
 * open, so they can try again.
 */
export function useJoinFounders(close: () => void) {
  const { state, api, tracker, refresh } = useSession();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [joining, setJoining] = useState(false);
  const familyId = state.status === 'ready' ? state.family.id : null;

  const join = async () => {
    if (!familyId || joining) return;
    setJoining(true);
    const result = await api.joinFoundersCircle(familyId);
    setJoining(false);
    if (result.ok) {
      close();
      tracker.track('founders_joined', { places_left: result.data });
      queryClient.setQueryData(foundersPlacesKey, result.data);
      await refresh();
      return;
    }
    if (result.error === 'founders_full') {
      close();
      tracker.track('founders_join_full', {});
      queryClient.setQueryData(foundersPlacesKey, 0);
      toast.show({ text: t.full });
      return;
    }
    toast.show({ text: t.failed, tone: 'warn' });
  };
  return { joining, join };
}
