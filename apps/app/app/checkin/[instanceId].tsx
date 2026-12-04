import { useEffect, useRef, useState } from 'react';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { buildSnapshot, CheckinSnapshot, FEEDBACK_MODULES, parseSetKey } from '@cocon/feedback';
import { isAppAdmin, loadCheckin } from '@cocon/data';
import { FormScreen } from '@cocon/ui';
import { CheckinForm } from '../../components/checkin/CheckinForm';
import { CheckinClosed, CheckinDone } from '../../components/checkin/CheckinEnd';
import { checkinKey } from '../../lib/checkins';
import { PLAN_KEY, usePlan } from '../../lib/plan';
import { planDate } from '../../lib/plan-words';
import { useSession } from '../../lib/session';
import { getLanguage, strings } from '../../strings';

const ENTRIES = ['reminder', 'push', 'email'] as const;

/** Spec 083 FR-010: `feature.scenario` as a form of its own, as the selector would freeze it today. */
function previewSnapshot(key: string | undefined): CheckinSnapshot | null {
  const ref = key ? parseSetKey(key) : null;
  const set = ref && FEEDBACK_MODULES.find((m) => m.feature === ref.feature)?.scenarios[ref.scenario];
  return ref && set ? CheckinSnapshot.parse(buildSnapshot([{ ...ref, version: set.version, activeDays: 3 }], FEEDBACK_MODULES)) : null;
}

/**
 * /checkin/[instanceId] (spec 082 FR-010): the check-in form, a full-screen modal (a centred card
 * from 600). Opened from its reminder (`entry` left out), a push (`?entry=push`) or 083's email.
 * Another member's link opens your own open check-in; an expired one says so. Always read fresh.
 * Spec 083: `?preview=feature.scenario` is the app admin's preview: that set's form, nothing saved.
 */
export default function CheckinRoute() {
  const params = useLocalSearchParams<{ instanceId: string; entry?: string; preview?: string }>();
  return params.preview !== undefined ? <CheckinPreview setKey={params.preview} /> : <CheckinAnswer instanceId={params.instanceId ?? ''} entry={params.entry} />;
}

function CheckinPreview({ setKey }: { setKey: string }) {
  const { state, client, tracker } = useSession();
  const userId = state.status === 'ready' ? state.userId : '';
  const admin = useQuery({ queryKey: ['app_admins', userId], queryFn: () => isAppAdmin(client), enabled: userId !== '', staleTime: Infinity });
  const [sent, setSent] = useState(false);
  const snapshot = previewSnapshot(setKey);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/menu' as Href));
  if (state.status !== 'ready' || admin.data === undefined) return null;
  if (!admin.data || !snapshot) return <CheckinClosed onHome={back} />;
  if (sent) return <CheckinDone onHome={back} />;
  return (
    <CheckinForm
      id="preview"
      snapshot={snapshot}
      answers={{}}
      language={getLanguage()}
      client={client}
      tracker={tracker}
      onClose={back}
      onSent={() => setSent(true)}
      onClosed={back}
      preview
    />
  );
}

function CheckinAnswer({ instanceId, entry: entryParam }: { instanceId: string; entry?: string }) {
  const params = { instanceId, entry: entryParam };
  const id = params.instanceId ?? '';
  const entry = ENTRIES.find((e) => e === params.entry) ?? 'reminder';
  const { state, client, tracker } = useSession();
  const queryClient = useQueryClient();
  const familyId = state.status === 'ready' ? state.family.id : null;
  const checkin = useQuery({ queryKey: [...checkinKey(id), 'form'], queryFn: () => loadCheckin(client, id), enabled: familyId !== null, staleTime: 0, gcTime: 0 });
  const [end, setEnd] = useState<'sent' | 'closed' | null>(null);
  const tracked = useRef(false);
  // Spec 095 FR-016: the done screen's date line, from the plan reloaded once the answers are in.
  const plan = usePlan();
  const sentNow = end === 'sent';
  useEffect(() => {
    if (sentNow) void queryClient.invalidateQueries({ queryKey: PLAN_KEY });
  }, [sentNow, queryClient]);
  const freeUntil = plan.data?.track === 'founders' && plan.data.state === 'free' && !plan.isFetching ? planDate(plan.data.free_until) : undefined;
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
  if (end === 'sent' || data?.state === 'sent') return <CheckinDone onHome={home} freeUntil={freeUntil} />;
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
