import { router, type Href } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { DEFAULT_SLOT_TIMES } from '@cocon/calendar';
import { loadCalendarSettings, setSlotTimes } from '@cocon/data';
import { TimesSettings } from '../../components/settings/TimesSettings';
import { calendarSettingsKey } from '../../lib/calendar-header';
import { useCalendarPrefs } from '../../lib/calendar-prefs';
import { useOnline } from '../../lib/online';
import { useSession } from '../../lib/session';
import { SettingsShell } from '../../components/settings/SettingsShell';

/** /settings/times (spec 100 FR-005, OC-SettingsTimes): the family's times of day, pushed from the Menu. */
function TimesSettingsRouteContent() {
  const { state, client, tracker } = useSession();
  const online = useOnline();
  const queryClient = useQueryClient();
  const { prefs } = useCalendarPrefs();
  const familyId = state.status === 'ready' ? state.family.id : null;
  const settings = useQuery({ queryKey: calendarSettingsKey(familyId ?? ''), queryFn: () => loadCalendarSettings(client), enabled: familyId !== null });
  if (state.status !== 'ready') return null;
  const owner = state.members.find((m) => m.user_id === state.family.owner_id);
  return (
    <TimesSettings
      slotTimes={settings.data?.slotTimes ?? DEFAULT_SLOT_TIMES}
      use24h={prefs.use24h}
      isOwner={state.me.role === 'owner'}
      ownerName={owner?.display_name ?? ''}
      onSaveSlots={async (slotTimes) => {
        await setSlotTimes(client, slotTimes);
        // Slot changes can pin events to custom times, so the calendar refetches too.
        await Promise.all([queryClient.invalidateQueries({ queryKey: calendarSettingsKey(state.family.id) }), queryClient.invalidateQueries({ queryKey: ['events'] })]);
      }}
      tracker={tracker}
      readOnly={!online}
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/menu' as Href))}
    />
  );
}

/** Spec 101: beside the Menu pane from 960. */
export default function TimesSettingsRoute() {
  return (
    <SettingsShell page="times">
      <TimesSettingsRouteContent />
    </SettingsShell>
  );
}
