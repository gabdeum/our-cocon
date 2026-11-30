import { z } from 'zod';
import { AppLanguage } from '@cocon/schemas';
import { FEATURES } from './features';

/**
 * Spec 081 FR-001/FR-002: the shape of a feature's check-in questions. The Zod schemas are the
 * source: the module types come from them, and 082's form parses a stored check-in
 * (`survey_instances.snapshot`) with them.
 */

/** Spec 076: every text a person reads, in every app language. Ids never change with it. */
export const Text = z.strictObject(Object.fromEntries(AppLanguage.options.map((l) => [l, z.string()])) as Record<AppLanguage, z.ZodString>);
export type Text = z.infer<typeof Text>;

export const Feature = z.enum(FEATURES);
export type Feature = z.infer<typeof Feature>;

export const SCENARIOS = ['heavy', 'light', 'lapsed', 'never_used'] as const;
export const Scenario = z.enum(SCENARIOS);
export type Scenario = z.infer<typeof Scenario>;

/** A stable id: lower case letters, digits and underscores. */
const Slug = z.string().regex(/^[a-z0-9_]+$/);

export const Option = z.strictObject({ id: Slug, label: Text });
export type Option = z.infer<typeof Option>;

/** FR-002: shown only when an earlier answer in the same set equals a value, or is one of several. */
export const ShowIf = z.union([
  z.strictObject({ questionId: z.string(), equals: z.union([z.string(), z.number(), z.boolean()]) }),
  z.strictObject({ questionId: z.string(), in: z.array(z.union([z.string(), z.number()])).min(1) }),
]);
export type ShowIf = z.infer<typeof ShowIf>;

export const SHORT_TEXT_MAX = 200;
export const LONG_TEXT_MAX = 1000;
export const TOP_N_DEFAULT = 2;

const base = { id: z.string(), prompt: Text, hint: Text.optional(), showIf: ShowIf.optional() };

export const Question = z.discriminatedUnion('type', [
  // Answer 1–5; the five labels go from low to high.
  z.strictObject({ ...base, type: z.literal('rating_5'), options: z.tuple([Text, Text, Text, Text, Text]) }),
  // Answer: an option id, or several; `other` adds "Other…" with a text box.
  z.strictObject({ ...base, type: z.literal('single_choice'), options: z.array(Option).min(2), other: z.boolean().optional() }),
  z.strictObject({ ...base, type: z.literal('multi_choice'), options: z.array(Option).min(2), other: z.boolean().optional() }),
  // Pick up to `max` (default 2), for priorities. No ranking.
  z.strictObject({ ...base, type: z.literal('top_n'), options: z.array(Option).min(2), max: z.int().min(1).optional() }),
  z.strictObject({ ...base, type: z.literal('yes_no') }),
  // Text answers are always optional and come last in a set.
  z.strictObject({ ...base, type: z.literal('short_text') }),
  z.strictObject({ ...base, type: z.literal('long_text') }),
]);
export type Question = z.infer<typeof Question>;
export type QuestionType = Question['type'];
export const TEXT_TYPES: readonly QuestionType[] = ['short_text', 'long_text'];

/** One scenario's questions. Bumping `version` makes a new set a household can be asked again (FR-006). */
export const QuestionSet = z.strictObject({
  version: z.int().min(1),
  /** The line above the first question; may use `{activeDays}`. */
  intro: Text,
  questions: z.array(Question).min(1),
});
export type QuestionSet = z.infer<typeof QuestionSet>;

export const FeedbackModule = z.strictObject({
  feature: Feature,
  /** Shown in the form, e.g. "Cooking mode". */
  label: Text,
  /** The day the feature shipped (YYYY-MM-DD): `never_used` waits 14 days after it. */
  releasedAt: z.iso.date(),
  scenarios: z.partialRecord(Scenario, QuestionSet),
});
export type FeedbackModule = z.infer<typeof FeedbackModule>;

/** FR-001: a feature's check-in questions. Typed, so a wrong feature key or question type doesn't compile. */
export function defineFeedback(module: FeedbackModule): FeedbackModule {
  return module;
}

/** Which set: the feature, the scenario and its version (`survey_instances.sets`, `survey_coverage`). */
export const SetRef = z.strictObject({ feature: Feature, scenario: Scenario, version: z.int().min(1) });
export type SetRef = z.infer<typeof SetRef>;

/**
 * FR-012 (Q5): a check-in as it was created, every language included, so the form shows the same
 * questions even after a module changes. `activeDays` fills the intro's `{activeDays}`.
 */
export const CheckinSnapshot = z.strictObject({
  sets: z.array(SetRef.extend({ label: Text, intro: Text, activeDays: z.int().min(0), questions: z.array(Question).min(1) })),
  closing: Question,
});
export type CheckinSnapshot = z.infer<typeof CheckinSnapshot>;
