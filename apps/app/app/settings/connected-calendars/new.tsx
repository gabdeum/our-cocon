import { Linking } from 'react-native';
import { router, type Href } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { createOutgoingCalendar } from '@cocon/data';
import { NewCalendar } from '../../../components/connected-calendars/NewCalendar';
import { useOnline } from '../../../lib/online';
import { outgoingCalendarsKey } from '../../../lib/outgoing-calendars';
import { useSession } from '../../../lib/session';
import { feedBaseUrl } from '../../../lib/calendar-feed';
import { systemShare } from '../../../lib/system-share';

/** /settings/connected-calendars/new (spec 099 FR-003): the 4-step create flow, full screen. */
export default function NewCalendarRoute() {
  const { state, client, tracker } = useSession();
  const online = useOnline();
  const queryClient = useQueryClient();
  if (state.status !== 'ready') return null;
  const close = () => (router.canGoBack() ? router.back() : router.replace('/settings/connected-calendars' as Href));
  return (
    <NewCalendar
      familyName={state.family.name}
      members={state.members}
      myMemberId={state.me.id}
      onCreate={async (settings) => {
        const created = await createOutgoingCalendar(client, settings);
        void queryClient.invalidateQueries({ queryKey: outgoingCalendarsKey(state.userId) });
        return created;
      }}
      onClose={close}
      copy={systemShare.copy}
      feedBase={feedBaseUrl()}
      openUrl={(url) => Linking.openURL(url)}
      tracker={tracker}
      readOnly={!online}
    />
  );
}
