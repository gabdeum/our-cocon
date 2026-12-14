import { router, type Href } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { loadCalendarSettings, setAwayTimeZone, setHomeTimeZone } from '@cocon/data';
import { DisplaySettings } from '../../components/settings/DisplaySettings';
import { calendarSettingsKey } from '../../lib/calendar-header';
import { useCalendarPrefs } from '../../lib/calendar-prefs';
import { deviceTimeZone } from '../../lib/clock';
import { useFamilySettings, useMyRecipeSettings } from '../../lib/family-settings';
import { useLanguage } from '../../lib/language';
import { useOnline } from '../../lib/online';
import { useSession } from '../../lib/session';
import { memberTravelKey, useMemberTravel } from '../../lib/travel';
import { strings } from '../../strings';
import { SettingsShell } from '../../components/settings/SettingsShell';

/** /settings/display (spec 100 FR-007, OC-SettingsDisplay): language, units, time and the calendar, for this member. */
function DisplaySettingsRouteContent() {
  const { state, client, tracker } = useSession();
  const online = useOnline();
  const queryClient = useQueryClient();
  const { prefs, change } = useCalendarPrefs();
  const { settings: family } = useFamilySettings();
  const { settings: mine, changeUnits } = useMyRecipeSettings();
  const { language } = useLanguage();
  const familyId = state.status === 'ready' ? state.family.id : null;
  const settings = useQuery({ queryKey: calendarSettingsKey(familyId ?? ''), queryFn: () => loadCalendarSettings(client), enabled: familyId !== null });
  const travel = useMemberTravel();
  if (state.status !== 'ready') return null;
  const familyTimeZone = settings.data?.homeTimeZone ?? null;
  // Spec 071: a move changes reminders and how events read, so those refetch too.
  const moved = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: calendarSettingsKey(state.family.id) }),
      queryClient.invalidateQueries({ queryKey: memberTravelKey(state.userId) }),
      queryClient.invalidateQueries({ queryKey: ['reminders'] }),
      queryClient.invalidateQueries({ queryKey: ['events'] }),
    ]);
  return (
    <DisplaySettings
      languageName={strings.settings.language.names[language]}
      onOpenLanguage={() => router.push('/settings/language' as Href)}
      units={mine.units ?? family.units}
      onUnitsChange={changeUnits}
      prefs={prefs}
      onChange={change}
      familyTimeZone={familyTimeZone}
      myTimeZone={travel.data?.awayTimeZone ?? null}
      phoneTimeZone={deviceTimeZone()}
      isOwner={state.me.role === 'owner'}
      onUsePhoneZone={async () => {
        const phone = deviceTimeZone();
        // FR-008: the member keeps their times on this phone's zone (spec 071 "Keep my times"); the first time, the owner sets the family's (spec 029 FR-010).
        if (familyTimeZone) await setAwayTimeZone(client, phone, phone);
        else await setHomeTimeZone(client, phone);
        await moved();
      }}
      onUseFamilyZone={async () => {
        // Spec 071 FR-005: back on the family's; remember the phone's zone was asked about, so the drawer doesn't open again at once.
        await setAwayTimeZone(client, null, deviceTimeZone());
        await moved();
      }}
      tracker={tracker}
      readOnly={!online}
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/menu' as Href))}
    />
  );
}

/** Spec 101: beside the Menu pane from 960. */
export default function DisplaySettingsRoute() {
  return (
    <SettingsShell page="display">
      <DisplaySettingsRouteContent />
    </SettingsShell>
  );
}
