import { Linking, View } from 'react-native';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { deleteOutgoingCalendar, resetOutgoingCalendarLink, updateOutgoingCalendar } from '@cocon/data';
import { PushedScreen, Text } from '@cocon/ui';
import { ManageCalendar } from '../../../components/connected-calendars/ManageCalendar';
import { useOnline } from '../../../lib/online';
import { outgoingCalendarsKey, useOutgoingCalendars } from '../../../lib/outgoing-calendars';
import { useSession } from '../../../lib/session';
import { feedBaseUrl } from '../../../lib/calendar-feed';
import { systemShare } from '../../../lib/system-share';
import { strings } from '../../../strings';
import { SettingsShell } from '../../../components/settings/SettingsShell';

const c = strings.connectedCalendars;

/** /settings/connected-calendars/[id] (spec 099 FR-008): manage one calendar. */
function ManageCalendarRouteContent() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, client, tracker } = useSession();
  const online = useOnline();
  const queryClient = useQueryClient();
  const calendars = useOutgoingCalendars();
  if (state.status !== 'ready') return null;
  const back = () => (router.canGoBack() ? router.back() : router.replace('/settings/connected-calendars' as Href));
  const refresh = () => queryClient.invalidateQueries({ queryKey: outgoingCalendarsKey(state.userId) });
  const calendar = calendars.data?.find((cal) => cal.id === id);
  if (!calendar) {
    return (
      <PushedScreen className="gap-16" topBar={{ back: { label: c.backToList, onPress: back } }}>
        {calendars.isPending ? (
          <View role="progressbar" aria-label={c.title} className="h-control-md rounded-md bg-surface-soft" />
        ) : (
          <Text color="ink-muted">{calendars.error ? c.loadFailed : c.notFound}</Text>
        )}
      </PushedScreen>
    );
  }
  return (
    <ManageCalendar
      key={calendar.id}
      calendar={calendar}
      members={state.members}
      myMemberId={state.me.id}
      onUpdate={async (change) => {
        await updateOutgoingCalendar(client, calendar.id, change);
        void refresh();
      }}
      onReset={async () => {
        const token = await resetOutgoingCalendarLink(client, calendar.id);
        void refresh();
        return token;
      }}
      onDelete={async () => {
        await deleteOutgoingCalendar(client, calendar.id);
        await refresh();
      }}
      onBack={back}
      copy={systemShare.copy}
      feedBase={feedBaseUrl()}
      openUrl={(url) => Linking.openURL(url)}
      tracker={tracker}
      readOnly={!online}
    />
  );
}

/** Spec 101: pushed from Connected calendars: in the panel, with its back link to that page. */
export default function ManageCalendarRoute() {
  return (
    <SettingsShell page="calendars" sub>
      <ManageCalendarRouteContent />
    </SettingsShell>
  );
}
