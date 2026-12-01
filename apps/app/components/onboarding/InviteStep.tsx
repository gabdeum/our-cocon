import { useEffect, useRef, useState } from 'react';
import { Text, useLayoutTier } from '@cocon/ui';
import type { InviteLink } from '@cocon/schemas';
import { copyInvite, shareInvite, type ShareDeps } from '../../lib/invite';
import { systemShare } from '../../lib/system-share';
import { useToast } from '../../lib/toast';
import { strings } from '../../strings';
import { InviteCard } from './InviteCard';
import { OnboardingFrame } from './OnboardingFrame';
import { useOnboardingFlow } from './useOnboardingFlow';
import { useOnboardingStep } from './useOnboardingStep';

const t = strings.onboarding.invite;

/**
 * /onboarding/invite (OC-Onboarding-Invite, spec 086): the last step on the create path. The
 * family's invite (made here if there's none), sent through the share sheet or copied, then "Done
 * for now, open our Cocon".
 */
export function InviteStep({ shareDeps = systemShare }: { shareDeps?: ShareDeps }) {
  const { session, kind, position, finish, back } = useOnboardingFlow();
  const { state, api, tracker } = session;
  const complete = useOnboardingStep(tracker, kind, 'invite');
  const toast = useToast();
  const [link, setLink] = useState<InviteLink | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const shared = useRef(0);

  // Bumped by "Try again" to ask once more.
  const [attempt, setAttempt] = useState(0);
  const wide = useLayoutTier().tier === 'expanded';

  useEffect(() => {
    let live = true;
    void api.currentInvite().then((r) => {
      if (!live) return;
      setLoading(false);
      if (!r.ok) return setFailed(true);
      setLink(r.data);
      if (r.data.created) tracker.track('invite_created', { source: 'onboarding', auto_renewed: r.data.renewed });
    });
    return () => {
      live = false;
    };
  }, [api, tracker, attempt]);

  function retry() {
    setLoading(true);
    setFailed(false);
    setAttempt((n) => n + 1);
  }

  if (state.status !== 'ready') return null;
  const family = state.family.name;

  async function send() {
    if (!link) return retry();
    const outcome = await shareInvite(link.token, family, shareDeps);
    if (outcome === 'dismissed') return;
    shared.current++;
    tracker.track('invite_shared', { method: 'share_sheet', source: 'onboarding' });
    if (outcome === 'copied') toast.show({ text: t.linkCopied });
  }

  async function copy() {
    if (!link) return;
    await copyInvite(link.token, shareDeps);
    shared.current++;
    tracker.track('invite_shared', { method: 'copy_link', source: 'onboarding' });
    toast.show({ text: t.linkCopied });
  }

  async function done() {
    complete(false);
    const ok = await finish({ invitesSent: shared.current });
    if (!ok) toast.show({ text: strings.onboarding.saveFailed, tone: 'warn' });
  }

  return (
    <OnboardingFrame
      position={position('invite')}
      wide="cards"
      onBack={() => back('/onboarding/plan')}
      title={t.title}
      lead={t.lead(family)}
      main={{ label: failed ? t.retry : t.send, icon: failed ? undefined : 'share', onPress: () => void send(), busy: loading }}
      secondary={{ label: t.done, onPress: () => void done() }}
    >
      {link ? <InviteCard link={link} wide={wide} onCopy={() => void copy()} /> : null}
      {failed ? (
        <Text role="alert" size={14} weight="700" color="warn">
          {t.failed}
        </Text>
      ) : null}
    </OnboardingFrame>
  );
}
