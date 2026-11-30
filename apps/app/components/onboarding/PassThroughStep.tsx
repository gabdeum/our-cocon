import { useState } from 'react';
import type { OnboardingStepKey } from '@cocon/schemas';
import { strings } from '../../strings';
import { OnboardingFrame } from './OnboardingFrame';
import { useOnboardingFlow } from './useOnboardingFlow';
import { useOnboardingStep } from './useOnboardingStep';

const t = strings.onboarding;

/** Each step specs 085–088 fill in, with its title and main button; until then it only moves on. */
const STEPS = {
  settings: { title: t.settings.title, main: t.settings.looksGood, optional: false },
  'join-settings': { title: t.settings.joinTitle, main: t.settings.looksGood, optional: false },
  assistant: { title: t.assistant.title, main: t.continue, optional: true },
  'join-assistant': { title: t.assistant.joinTitle, main: t.continue, optional: true },
  plan: { title: t.plan.title, main: t.continue, optional: true },
  invite: { title: t.invite.title, main: t.invite.done, optional: false },
} as const;

export type PassThroughKey = keyof typeof STEPS;

/** Spec 084: a step that's built later (085–088), as a frame that moves on. */
export function PassThroughStep({ step }: { step: PassThroughKey }) {
  const { session, kind, position, advance, finish, back } = useOnboardingFlow();
  const complete = useOnboardingStep(session.tracker, kind, step as OnboardingStepKey);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const s = STEPS[step];
  const at = position(step as OnboardingStepKey);
  const go = async (skipped: boolean) => {
    setBusy(true);
    setFailed(false);
    complete(skipped);
    const ok = step === 'invite' ? await finish() : await advance(step as OnboardingStepKey);
    setBusy(false);
    if (!ok) setFailed(true);
  };
  const overline = s.optional && at ? (step === 'join-assistant' ? t.lastOptional : t.stepOptional(at.n, at.of)) : undefined;
  return (
    <OnboardingFrame
      position={at}
      overline={overline}
      onBack={() => back('/onboarding')}
      onSkip={s.optional ? () => void go(true) : undefined}
      title={s.title}
      lead={failed ? t.saveFailed : undefined}
      main={{ label: s.main, onPress: () => void go(false), busy }}
    />
  );
}
