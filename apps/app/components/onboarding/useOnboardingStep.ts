import { useEffect, useRef } from 'react';
import type { OnboardingStepKey, Tracker } from '@cocon/schemas';
import { analyticsPath, type OnboardingKind } from '../../lib/onboarding';

/**
 * What this app run knows about the person's onboarding, for its events (spec 084 Tracking): whether
 * they came from an invite link, and when they started. Lost on reload; the events then count from
 * the member's join time instead.
 */
export const onboardingRun = { fromLink: false, startedAt: null as number | null };

/** Sends `onboarding_step_viewed` once, and returns what to call when the step is done or skipped. */
export function useOnboardingStep(tracker: Tracker, kind: OnboardingKind, step: OnboardingStepKey) {
  const shownAt = useRef(Date.now());
  const path = analyticsPath(kind, onboardingRun.fromLink);
  useEffect(() => {
    shownAt.current = Date.now();
    tracker.track('onboarding_step_viewed', { path, step });
  }, [tracker, path, step]);
  return (skipped = false) =>
    tracker.track('onboarding_step_completed', { path, step, skipped, seconds_on_step: Math.max(0, Math.round((Date.now() - shownAt.current) / 1000)) });
}

/** Seconds since onboarding started: this run's start, else the member's join time. */
export function onboardingSeconds(joinedAt: string): number {
  const start = onboardingRun.startedAt ?? Date.parse(joinedAt);
  return Math.max(0, Math.round((Date.now() - start) / 1000));
}
