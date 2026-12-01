import { z } from 'zod';

/**
 * Spec 088 (build plan Q7): the numbers the onboarding Plan step explains. Nothing charges or
 * counts down yet: the entitlements spec (032-later L175) uses the same numbers.
 */
/** Gabriel, 2026-12-01: $3 a month after the free time. */
export const PLAN_PRICE_USD = 3;
/** The standard free month, from the day the family is made. */
export const FREE_TRIAL_DAYS = 30;
/** FR-005: the reminder comes 5 days before the end (so "Day 25" on the standard month). */
export const TRIAL_REMINDER_DAYS_BEFORE = 5;
/** Founders' circle: 1 free month, plus 1 for each check-in answered, up to 6 in all. */
export const FOUNDERS_MAX_FREE_MONTHS = 6;

export const PlanTrack = z.enum(['standard', 'founders']);
export type PlanTrack = z.infer<typeof PlanTrack>;

/** `choose_plan`: the track the family is on now; `full` when the circle filled up first (the race). */
export const PlanChosen = z.object({ track: PlanTrack, places_left: z.int().min(0).nullable(), full: z.boolean() });
export type PlanChosen = z.infer<typeof PlanChosen>;
