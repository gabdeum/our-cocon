import { useEffect, useRef } from 'react';
import type { OnboardingStepKey, Tracker } from '@cocon/schemas';
import type { DeviceDefaults } from '../../lib/device-defaults';
import { analyticsPath, type OnboardingKind } from '../../lib/onboarding';
import type { SettingsChoice } from './DeviceSettings';

/**
 * What this app run knows about the person's onboarding, for its events (spec 084 Tracking): whether
 * they came from an invite link, when they started, and whether the Assistant step connected one
 * (spec 087, for `onboarding_completed`). Lost on reload; the events then count from
 * the member's join time instead.
 */
export const onboardingRun = { fromLink: false, startedAt: null as number | null, assistantConnected: false };

/**
 * Spec 085: the Settings step's detection and what was picked since, so a trip to Language and back
 * keeps the choices and the device is read (and `onboarding_defaults_detected` sent) once per run.
 */
export const settingsDraft: { found: DeviceDefaults | null; choice: SettingsChoice | null; sent: boolean } = { found: null, choice: null, sent: false };

/** A new onboarding run (Welcome's buttons, or an invite link): nothing carried over from an earlier one. */
export function startOnboardingRun(fromLink: boolean) {
  onboardingRun.startedAt = fromLink ? (onboardingRun.startedAt ?? Date.now()) : Date.now();
  onboardingRun.fromLink = fromLink;
  onboardingRun.assistantConnected = false;
  Object.assign(settingsDraft, { found: null, choice: null, sent: false });
}

/** Sends `onboarding_step_viewed` once, and returns what to call when the step is done or skipped. */
export function useOnboardingStep(tracker: Tracker, kind: OnboardingKind, step: OnboardingStepKey) {
  // Set when the step shows (the effect below).
  const shownAt = useRef(0);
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
