import { router, type Href } from 'expo-router';
import type { MemberColor, OnboardingStepKey } from '@cocon/schemas';
import { pendingSave, pendingSavePath } from '../../lib/pending-save';
import { analyticsPath, nextStep, stepPosition, type OnboardingKind } from '../../lib/onboarding';
import { useSession } from '../../lib/session';
import { strings } from '../../strings';
import { onboardingRun, onboardingSeconds } from './useOnboardingStep';

/**
 * About you on the create path comes before the family exists: what was picked waits here for Name
 * your Cocon, which makes the family with it (spec 084 US1.2).
 */
export const createDraft: { name: string | null; colour: MemberColor | null } = { name: null, colour: null };

/** "The Martin Cocon" → "Martin", in whichever language made it; "Our Cocon" → "". Anything else as is. */
export function familyFromCocon(name: string): string {
  const [before = '', after = ''] = strings.onboarding.nameCocon.cocon('\u0000').split('\u0000');
  if (name === strings.onboarding.nameCocon.cocon('')) return '';
  if (name.startsWith(before) && name.endsWith(after) && name.length > before.length + after.length) return name.slice(before.length, name.length - after.length);
  return name;
}

/**
 * Where the person is in onboarding and how to move on (spec 084): the path (an owner is creating,
 * anyone else joined), moving to the next step (saved on the member, FR-007), going back, and finishing.
 */
export function useOnboardingFlow() {
  const session = useSession();
  const { state, api, tracker, refresh } = session;
  const kind: OnboardingKind = state.status === 'ready' && state.me.role !== 'owner' ? 'join' : 'create';

  const back = (fallback: Href) => (router.canGoBack() ? router.back() : router.replace(fallback));

  /** Saves the step after `from` and opens it; false when it couldn't save. */
  async function advance(from: OnboardingStepKey): Promise<boolean> {
    const to = nextStep(kind, from);
    if (!to) return finish();
    const saved = await api.setOnboardingStep(to);
    if (!saved.ok) return false;
    await refresh();
    router.push(`/onboarding/${to}` as Href);
    return true;
  }

  /** FR-007: done for good, on every device. Then Home, or a shared recipe waiting to be saved. */
  async function finish(extra: { assistantConnected?: boolean; invitesSent?: number } = {}): Promise<boolean> {
    if (state.status !== 'ready') return false;
    const done = await api.setOnboardingStep(kind === 'create' ? 'invite' : 'join-done', true);
    if (!done.ok) return false;
    tracker.track('onboarding_completed', {
      path: analyticsPath(kind, onboardingRun.fromLink),
      total_seconds: onboardingSeconds(state.me.joined_at),
      assistant_connected: extra.assistantConnected ?? onboardingRun.assistantConnected,
      ...(kind === 'create' ? { founders: state.family.founders_joined_at !== null } : {}),
      invites_sent: extra.invitesSent ?? 0,
    });
    await refresh();
    const waiting = await pendingSave();
    router.replace((waiting ? pendingSavePath(waiting) : '/') as Href);
    return true;
  }

  return { session, kind, position: (step: OnboardingStepKey) => stepPosition(kind, step), advance, finish, back };
}
