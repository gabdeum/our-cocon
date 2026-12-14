import { z } from 'zod';

/**
 * Spec 088 (build plan Q7): the numbers the onboarding Plan step explains, which spec 095 (the free
 * period and the subscription) applies: the database mirrors them in `family_free_until`.
 */
/**
 * Gabriel, 2026-12-01: $3 a month after the free time. What's charged is set in App Store Connect;
 * this is the price shown where Apple's isn't known (the web, the website). To change the price:
 * docs/operations.md › iPhone app › Changing the price.
 */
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

// --- Spec 095: the free period and the family subscription ------------------------------------

/** FR-007: the one auto-renewable product, in the subscription group "Our Cocon". */
export const PLAN_PRODUCT_ID = 'cocon_family_monthly';
/** FR-012: Apple asks for both on the paywall (spec 090's pages). */
export const TERMS_URL = 'https://ourcocon.com/terms';
export const PRIVACY_URL = 'https://ourcocon.com/privacy';
/** Spec 100: Menu › Help & feedback opens the site's support page until spec 103's page ships. */
export const SUPPORT_URL = 'https://ourcocon.com/support';
/** FR-005: the database's refusal for a read-only family (SQLSTATE 42501, this hint). */
export const READ_ONLY_HINT = 'read_only';

/** FR-004: what the family may do now (`family_access`). */
export const PlanState = z.enum(['free', 'subscribed', 'complimentary', 'read_only']);
export type PlanState = z.infer<typeof PlanState>;

export const SubscriptionStatus = z.enum(['active', 'grace', 'expired', 'refunded', 'revoked']);
export type SubscriptionStatus = z.infer<typeof SubscriptionStatus>;

/** Postgres `infinity` (a free plan for good) or a date. */
const Until = z.union([z.literal('infinity'), z.string()]);

/** `my_plan()`: Settings › Plan, the banners and the paywall. Only live subscriptions are listed. */
export const MyPlan = z.object({
  state: PlanState,
  changes_at: z.string().nullable(),
  free_until: z.string(),
  track: PlanTrack,
  complimentary_until: Until.nullable(),
  subscriptions: z.array(
    z.object({
      member_name: z.string().nullable(),
      status: SubscriptionStatus,
      expires_at: z.string().nullable(),
      environment: z.enum(['production', 'sandbox']),
      mine: z.boolean(),
    }),
  ),
  can_buy: z.boolean(),
});
export type MyPlan = z.infer<typeof MyPlan>;

/** FR-019: `admin_find_family(email)`, null when no Cocon has that email. */
export const FoundFamily = z.object({ family_id: z.uuid(), name: z.string(), members: z.array(z.string()), complimentary_until: Until.nullable() });
export type FoundFamily = z.infer<typeof FoundFamily>;

/** FR-019: one row of `admin_free_plans()`. */
export const FreePlan = z.object({ family_id: z.uuid(), name: z.string(), members: z.array(z.string()), until: Until });
export type FreePlan = z.infer<typeof FreePlan>;

/** FR-013: the "ends on" banner shows from this many days before the end (as the email). */
export function trialEndingSoon(plan: Pick<MyPlan, 'state' | 'changes_at'>, now: Date): boolean {
  if (plan.state !== 'free' || plan.changes_at === null) return false;
  const left = new Date(plan.changes_at).getTime() - now.getTime();
  return left > 0 && left <= TRIAL_REMINDER_DAYS_BEFORE * 24 * 60 * 60 * 1000;
}

/** Postgres error fields, as PostgREST and supabase-js give them. */
export function isReadOnlyError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const e = error as { code?: unknown; hint?: unknown };
  return e.code === '42501' && e.hint === READ_ONLY_HINT;
}
