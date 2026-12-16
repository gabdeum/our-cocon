import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { usePathname, useSegments } from 'expo-router';
import { foundersInviteDue } from '@cocon/schemas';
import { useOnline } from '../../lib/online';
import { useSession } from '../../lib/session';
import { useToast } from '../../lib/toast';
import { strings } from '../../strings';
import { FoundersInviteSheet } from './FoundersInviteSheet';

const t = strings.founders;
/** FR-004: places left is read again at most every 5 minutes. */
const PLACES_STALE_MS = 5 * 60 * 1000;
export const foundersPlacesKey = ['founders', 'placesLeft'] as const;

/** Pages the invite never covers: cooking mode (FR-005), shared pages, sign-in and joining. */
const AWAY = ['r', 'e', 'g', 'l', 'oauth', 'join', 'auth', 'welcome'];
const cooking = (pathname: string) => /^\/recipes\/[^/]+\/cook\/?$/.test(pathname);

/**
 * Spec 080, mounted once at the root: after the household's 7th day, on an app open, the Founders'
 * circle invite (FR-005, FR-006). Waits while another sheet that opens by itself is up (`waiting`:
 * the travel sheet, spec 071), and while cooking.
 */
export function FoundersInviteHost({ waiting = false }: { waiting?: boolean }) {
  const { state, api, tracker, refresh } = useSession();
  const queryClient = useQueryClient();
  const toast = useToast();
  const online = useOnline();
  const pathname = usePathname();
  const [first] = useSegments();
  const [open, setOpen] = useState<number | null>(null);
  const [joining, setJoining] = useState(false);
  // FR-005: once per app open at most. Mounted once at the root, so this lives as long as the launch.
  const [shown, setShown] = useState(false);

  const family = state.status === 'ready' ? state.family : null;
  // Only asks for places left when everything else already says yes.
  const maybe = family !== null && online && !shown && foundersInviteDue(family, 1, new Date());
  const places = useQuery({
    queryKey: foundersPlacesKey,
    queryFn: async () => {
      const result = await api.foundersPlacesLeft();
      if (!result.ok) throw new Error(result.error);
      return result.data;
    },
    enabled: maybe,
    staleTime: PLACES_STALE_MS,
  });

  const here = !AWAY.includes(first ?? '') && !cooking(pathname);
  const placesLeft = places.data;
  if (maybe && here && !waiting && placesLeft !== undefined && open === null && foundersInviteDue(family, placesLeft, new Date())) {
    setShown(true);
    setOpen(placesLeft);
  }
  useEffect(() => {
    if (open !== null) tracker.track('founders_invite_shown', { places_left: open });
  }, [open, tracker]);

  const join = async () => {
    if (!family || joining) return;
    setJoining(true);
    const result = await api.joinFoundersCircle(family.id);
    setJoining(false);
    if (result.ok) {
      setOpen(null);
      tracker.track('founders_joined', { places_left: result.data });
      queryClient.setQueryData(foundersPlacesKey, result.data);
      await refresh();
      return;
    }
    // FR-007: someone took the last place first. The invite stops: no places are left.
    if (result.error === 'founders_full') {
      setOpen(null);
      tracker.track('founders_join_full', {});
      queryClient.setQueryData(foundersPlacesKey, 0);
      toast.show({ text: t.full });
      return;
    }
    // The sheet stays open, so they can try again.
    toast.show({ text: t.failed, tone: 'warn' });
  };

  // FR-006: "Not now" (and the scrim, or a swipe down). The second one hides it for good.
  const notNow = async () => {
    if (joining) return;
    setOpen(null);
    const result = await api.dismissFoundersInvite();
    if (!result.ok) return;
    tracker.track('founders_invite_dismissed', { dismissal_count: Math.min(2, Math.max(1, result.data)) });
    await refresh();
  };

  return <FoundersInviteSheet placesLeft={open} joining={joining} onJoin={() => void join()} onNotNow={() => void notNow()} />;
}
