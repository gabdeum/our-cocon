import { useRef, useState } from 'react';
import type { HostInstance } from 'react-native';
import type { PlacedReminder } from '@cocon/data';
import { CheckinRow } from '@cocon/ui';
import { openCheckin, useCheckinDetail } from '../../lib/checkins';
import { snoozedTitle } from '../../lib/reminders';
import { strings } from '../../strings';
import { CheckinMenu } from './CheckinMenu';

const k = strings.checkin;

/**
 * Spec 082 FR-004, FR-005 (OC-CheckinReminderRow): a check-in on Home or the Reminders screen. The
 * row opens the form; it has no tick box; its ⋮ opens Later and Skip. The "+1 month" tag shows for
 * founders, which every household with a check-in is.
 */
export function CheckinReminderRow({ row, today, tz, use24h, readOnly, last }: { row: PlacedReminder; today: string; tz: string; use24h: boolean; readOnly?: boolean; last?: boolean }) {
  const detail = useCheckinDetail(row.survey_instance_id);
  const [menu, setMenu] = useState(false);
  const anchor = useRef<HostInstance>(null);
  const id = row.survey_instance_id;
  return (
    <>
      <CheckinRow
        title={k.title}
        detail={row.snoozed && row.snoozed_until ? snoozedTitle(row.snoozed_until, { today, tz, use24h }) : detail}
        tag={k.tag}
        snoozed={row.snoozed ? strings.reminders.snoozedPill : undefined}
        onOpen={() => id && openCheckin(id)}
        openLabel={k.open}
        onMenu={readOnly ? undefined : () => setMenu(true)}
        menuLabel={k.more}
        menuExpanded={menu}
        menuRef={anchor}
        last={last}
      />
      {menu ? <CheckinMenu row={row} anchorRef={anchor} onClose={() => setMenu(false)} /> : null}
    </>
  );
}
