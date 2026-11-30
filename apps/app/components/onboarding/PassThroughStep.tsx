import { useState } from 'react';
import type { OnboardingStepKey } from '@cocon/schemas';
import { strings } from '../../strings';
import { OnboardingFrame } from './OnboardingFrame';
import { useOnboardingFlow } from './useOnboardingFlow';
import { useOnboardingStep } from './useOnboardingStep';

const t = strings.onboarding;

/** The step spec 088 fills in, with its title and main button; until then it only moves on. */
const STEPS = {
  plan: { title: t.plan.title, main: t.continue, optional: true },
} as const;

export type PassThroughKey = keyof typeof STEPS;

/** Spec 084: a step that's built later (088), as a frame that moves on. */
export function PassThroughStep({ step }: { step: PassThroughKey }) {
  const { session, kind, position, advance, back } = useOnboardingFlow();
  const complete = useOnboardingStep(session.tracker, kind, step as OnboardingStepKey);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const s = STEPS[step];
  const at = position(step as OnboardingStepKey);
  const go = async (skipped: boolean) => {
    setBusy(true);
    setFailed(false);
    complete(skipped);
    const ok = await advance(step as OnboardingStepKey);
    setBusy(false);
    if (!ok) setFailed(true);
  };
  const overline = s.optional && at ? t.stepOptional(at.n, at.of) : undefined;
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
