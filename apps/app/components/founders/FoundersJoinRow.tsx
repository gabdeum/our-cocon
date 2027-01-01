import { useState } from 'react';
import { ListGroup, ListRow } from '@cocon/ui';
import { canJoinFounders, FOUNDERS_CAP, FOUNDERS_MAX_FREE_MONTHS } from '@cocon/schemas';
import { useFoundersPlaces, useJoinFounders } from '../../lib/founders';
import { useOnline } from '../../lib/online';
import { useSession } from '../../lib/session';
import { strings } from '../../strings';
import { SettingsGroup } from '../settings/SettingsPage';
import { FoundersInviteSheet } from './FoundersInviteSheet';

/**
 * Spec 080 FR-010: on Plan, a family that isn't in the Founders' circle can still join while places
 * are left: the row opens the invite sheet. "Not now" here only closes it.
 */
export function FoundersJoinRow() {
  const { state, tracker } = useSession();
  const online = useOnline();
  const [open, setOpen] = useState<number | null>(null);
  const { joining, join } = useJoinFounders(() => setOpen(null));
  const family = state.status === 'ready' ? state.family : null;
  const now = new Date();
  // Only asks for places left when everything else already says yes.
  const places = useFoundersPlaces(family !== null && online && canJoinFounders(family, 1, now)).data;
  if (!family || places === undefined || !canJoinFounders(family, places, now)) return null;

  const show = () => {
    setOpen(places);
    tracker.track('founders_invite_shown', { places_left: places, source: 'settings' });
  };
  return (
    <>
      <SettingsGroup title={strings.plan.foundersHeading} hint={strings.founders.placesLeft(places, FOUNDERS_CAP)}>
        <ListGroup>
          <ListRow title={strings.founders.title} sub={strings.plan.foundersSub(FOUNDERS_MAX_FREE_MONTHS)} leading={{ kind: 'icon', icon: 'sparkle' }} trailing={{ kind: 'chevron' }} disabled={!online} onPress={show} last />
        </ListGroup>
      </SettingsGroup>
      <FoundersInviteSheet placesLeft={open} joining={joining} onJoin={() => void join()} onNotNow={() => !joining && setOpen(null)} />
    </>
  );
}
