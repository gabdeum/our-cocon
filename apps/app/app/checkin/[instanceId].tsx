import { useEffect, useRef, useState } from 'react';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { loadCheckin } from '@cocon/data';
import { FormScreen } from '@cocon/ui';
import { CheckinForm } from '../../components/checkin/CheckinForm';
import { CheckinClosed, CheckinDone } from '../../components/checkin/CheckinEnd';
import { checkinKey } from '../../lib/checkins';
import { useSession } from '../../lib/session';
import { getLanguage, strings } from '../../strings';

const ENTRIES = ['reminder', 'push', 'email'] as const;

/**
 * /checkin/[instanceId] (spec 082 FR-010): the check-in form, a full-screen modal (a centred card
 * from 600). Opened from its reminder (`entry` left out), a push (`?entry=push`) or 083's email.
 * Another member's link opens your own open check-in; an expired one says so. Always read fresh.
 */
export default function CheckinRoute() {
  const params = useLocalSearchParams<{ instanceId: string; entry?: string }>();
  const id = params.instanceId ?? '';
  const entry = ENTRIES.find((e) => e === params.entry) ?? 'reminder';
  const { state, client, tracker } = useSession();
  const queryClient = useQueryClient();
  const familyId = state.status === 'ready' ? state.family.id : null;
  const checkin = useQuery({ queryKey: [...checkinKey(id), 'form'], queryFn: () => loadCheckin(client, id), enabled: familyId !== null, staleTime: 0, gcTime: 0 });
  const [end, setEnd] = useState<'sent' | 'closed' | null>(null);
  const tracked = useRef(false);
  const data = checkin.data;

  useEffect(() => {
    if (data?.state === 'mine') router.replace(`/checkin/${data.id}` as Href);
    if (data?.state === 'open' && !tracked.current) {
      tracked.current = true;
      tracker.track('checkin_opened', { instance_id: data.id, entry });
    }
  }, [data, entry, tracker]);

  const refresh = () => void queryClient.invalidateQueries({ queryKey: ['reminders', familyId ?? ''] });
  const back = () => {
    refresh();
    if (router.canGoBack()) router.back();
    else router.replace('/' as Href);
  };
  const home = () => {
    refresh();
    router.dismissTo('/' as Href);
  };

  if (state.status !== 'ready') return null;
  if (end === 'sent' || data?.state === 'sent') return <CheckinDone onHome={home} />;
  if (end === 'closed' || data?.state === 'closed') return <CheckinClosed onHome={home} />;
  if (checkin.isError) return <CheckinClosed onHome={home} text={strings.checkin.loadFailed} />;
  if (data?.state !== 'open') return <FormScreen bar={null} card onDismiss={back}>{null}</FormScreen>;
  return (
    <CheckinForm
      id={data.id}
      snapshot={data.snapshot}
      answers={data.answers}
      language={getLanguage()}
      client={client}
      tracker={tracker}
      onClose={back}
      onSent={() => {
        refresh();
        setEnd('sent');
      }}
      onClosed={() => {
        refresh();
        setEnd('closed');
      }}
    />
  );
}
