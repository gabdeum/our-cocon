/**
 * Spec 079 FR-001: the features whose use is recorded (`feature_usage_events.feature`), for the
 * check-in selector (081). A new feature adds its key here and to the `usage_feature` enum in a
 * migration; features.test.ts keeps the two the same.
 */
export const FEATURES = ['recipes', 'groceries', 'cooking_mode', 'calendar', 'reminders', 'assistant'] as const;
export type Feature = (typeof FEATURES)[number];
