import { useEffect, useState } from 'react';
import { usePathname, useSegments } from 'expo-router';
import { foundersInviteDue } from '@cocon/schemas';
import { useFoundersPlaces, useJoinFounders } from '../../lib/founders';
import { useOnline } from '../../lib/online';
import { opensByItself } from '../../lib/opening-sheets';
import { useSession } from '../../lib/session';
import { FoundersInviteSheet } from './FoundersInviteSheet';

/** Cooking mode, which the invite never covers either (FR-005). */
const cooking = (pathname: string) => /^\/recipes\/[^/]+\/cook\/?$/.test(pathname);

/**
 * Spec 080, mounted once at the root: after the household's 7th day, on an app open, the Founders'
 * circle invite (FR-005, FR-006). Waits while another sheet that opens by itself is up (`waiting`:
 * the travel sheet, spec 071), and while cooking. Never for a directory's review account (spec 093):
 * its family is put back as new every night, so it would ask every day.
 */
export function FoundersInviteHost({ waiting = false }: { waiting?: boolean }) {
  const { state, api, tracker, refresh, review } = useSession();
  const online = useOnline();
  const pathname = usePathname();
  const [first] = useSegments();
  const [open, setOpen] = useState<number | null>(null);
  const { joining, join } = useJoinFounders(() => setOpen(null));
  // FR-005: once per app open at most. Mounted once at the root, so this lives as long as the launch.
  const [shown, setShown] = useState(false);

  const family = state.status === 'ready' ? state.family : null;
  // Only asks for places left when everything else already says yes.
  const maybe = family !== null && !review && online && !shown && foundersInviteDue(family, 1, new Date());
  const places = useFoundersPlaces(maybe);

  const here = opensByItself(first) && !cooking(pathname);
  const placesLeft = places.data;
  if (maybe && here && !waiting && placesLeft !== undefined && open === null && foundersInviteDue(family, placesLeft, new Date())) {
    setShown(true);
    setOpen(placesLeft);
  }
  useEffect(() => {
    if (open !== null) tracker.track('founders_invite_shown', { places_left: open, source: 'app_open' });
  }, [open, tracker]);

  // FR-006: "Not now" (and the scrim, or a swipe down) hides it for good; Plan keeps a way to join (FR-010).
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
