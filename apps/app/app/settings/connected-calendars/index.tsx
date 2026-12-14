import { router, type Href } from 'expo-router';
import { ConnectedCalendars } from '../../../components/connected-calendars/ConnectedCalendars';
import { useOnline } from '../../../lib/online';
import { useOutgoingCalendars } from '../../../lib/outgoing-calendars';
import { useSession } from '../../../lib/session';
import { feedBaseUrl } from '../../../lib/calendar-feed';
import { systemShare } from '../../../lib/system-share';
import { SettingsShell } from '../../../components/settings/SettingsShell';

/** /settings/connected-calendars (spec 099 FR-002): Menu › Connected calendars. */
function ConnectedCalendarsRouteContent() {
  const { state, tracker } = useSession();
  const online = useOnline();
  const calendars = useOutgoingCalendars();
  if (state.status !== 'ready') return null;
  return (
    <ConnectedCalendars
      calendars={calendars.error ?? calendars.data ?? null}
      members={state.members}
      myMemberId={state.me.id}
      onNew={() => router.push('/settings/connected-calendars/new' as Href)}
      onOpen={(id) => router.push(`/settings/connected-calendars/${id}` as Href)}
      onRetry={() => void calendars.refetch()}
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/menu' as Href))}
      copy={systemShare.copy}
      feedBase={feedBaseUrl()}
      tracker={tracker}
      readOnly={!online}
    />
  );
}

/** Spec 101: beside the Menu pane from 960. */
export default function ConnectedCalendarsRoute() {
  return (
    <SettingsShell page="calendars">
      <ConnectedCalendarsRouteContent />
    </SettingsShell>
  );
}
