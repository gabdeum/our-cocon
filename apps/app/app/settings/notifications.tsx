import { router, type Href } from 'expo-router';
import { NotificationSettings } from '../../components/settings/NotificationSettings';
import { useCalendarPrefs } from '../../lib/calendar-prefs';
import { useNotifications } from '../../lib/notifications-context';
import { useOnline } from '../../lib/online';
import { useSession } from '../../lib/session';
import { SettingsShell } from '../../components/settings/SettingsShell';

/** /settings/notifications (specs 046 and 100, OC-SettingsNotifV2): this phone's switches, the member's default reminder and quiet hours. */
function NotificationSettingsRouteContent() {
  const { state, tracker } = useSession();
  const online = useOnline();
  const notifications = useNotifications();
  const { prefs, change } = useCalendarPrefs();
  if (state.status !== 'ready') return null;
  return (
    <NotificationSettings
      supported={notifications.supported}
      status={notifications.status}
      prefs={notifications.prefs}
      onPref={notifications.setPref}
      defaultReminder={prefs.default_reminder}
      onDefaultReminder={(default_reminder) => change({ default_reminder })}
      quietHours={{ from: prefs.quiet_from, to: prefs.quiet_to }}
      onQuietHours={({ from, to }) => change({ quiet_from: from, quiet_to: to })}
      quietEnabled={prefs.quiet_enabled}
      onQuietEnabled={(quiet_enabled) => change({ quiet_enabled })}
      use24h={prefs.use24h}
      managedNames={state.members.filter((m) => m.user_id === null).map((m) => m.display_name)}
      onTurnOn={() => void notifications.turnOn('settings')}
      onOpenSettings={notifications.openSettings}
      tracker={tracker}
      readOnly={!online}
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/menu' as Href))}
    />
  );
}

/** Spec 101: beside the Menu pane from 960. */
export default function NotificationSettingsRoute() {
  return (
    <SettingsShell page="notifications">
      <NotificationSettingsRouteContent />
    </SettingsShell>
  );
}
