import { CLOSING_QUESTION } from './closing';
import type { CheckinSnapshot, FeedbackModule, Scenario, SetRef } from './define';
import type { Feature } from './features';

/** Spec 081 FR-011: from this many active days in 14, a feature is used heavily (tune after the first round). */
export const HEAVY_DAYS = 4;
/** FR-011 step 5: at most this many sets, and this many questions before the closing one (SC-004). */
export const MAX_SETS = 2;
export const MAX_QUESTIONS = 5;
/** FR-011 step 4: a feature nobody used is asked about once it has been out this many days. */
export const NEVER_USED_AFTER_DAYS = 14;

/** One feature's use over a period (079 `feature_usage_score`). */
export type FeatureScore = { feature: Feature; active_days: number; last_used_day: string | null };

/** A chosen set, and the active days its intro mentions. */
export type PickedSet = SetRef & { activeDays: number };

export const setKey = (s: SetRef) => `${s.feature}.${s.scenario}.v${s.version}`;

function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/**
 * FR-011: the sets for one household's next check-in, in order. The features used in the last 14
 * days first (most active days, then most recent), `heavy` from HEAVY_DAYS, else `light`; a covered
 * set skips its feature (no other scenario instead). Then `lapsed` (used only in the 14 days
 * before), then `never_used` (never used, out for NEVER_USED_AFTER_DAYS, oldest first). Stops at
 * MAX_SETS; a set that would go past MAX_QUESTIONS is passed over for the next one. Empty: nothing
 * left to ask (step 6).
 */
export function selectSets(input: {
  modules: readonly FeedbackModule[];
  /** Usage in the last 14 days, and in the 14 before. */
  last14: readonly FeatureScore[];
  prev14: readonly FeatureScore[];
  /** Every feature the household ever used (079 `feature_usage_seen`). */
  seen: readonly Feature[];
  covered: readonly SetRef[];
  /** The household's home day, YYYY-MM-DD. */
  today: string;
}): PickedSet[] {
  const { modules, today } = input;
  const covered = new Set(input.covered.map(setKey));
  const byFeature = new Map(modules.map((m) => [m.feature, m]));
  const recent = new Map(input.last14.filter((s) => s.active_days > 0).map((s) => [s.feature, s]));
  const byRecency = (a: FeatureScore, b: FeatureScore) => b.active_days - a.active_days || (b.last_used_day ?? '').localeCompare(a.last_used_day ?? '');

  const candidates: { feature: Feature; scenario: Scenario; activeDays: number }[] = [
    ...[...recent.values()].sort(byRecency).map((s) => ({ feature: s.feature, scenario: (s.active_days >= HEAVY_DAYS ? 'heavy' : 'light') as Scenario, activeDays: s.active_days })),
    ...input.prev14
      .filter((s) => s.active_days > 0 && !recent.has(s.feature))
      .sort(byRecency)
      .map((s) => ({ feature: s.feature, scenario: 'lapsed' as const, activeDays: 0 })),
    ...modules
      .filter((m) => !input.seen.includes(m.feature) && !recent.has(m.feature) && addDays(m.releasedAt, NEVER_USED_AFTER_DAYS) <= today)
      .sort((a, b) => a.releasedAt.localeCompare(b.releasedAt))
      .map((m) => ({ feature: m.feature, scenario: 'never_used' as const, activeDays: 0 })),
  ];

  const picked: PickedSet[] = [];
  let questions = 0;
  for (const c of candidates) {
    if (picked.length >= MAX_SETS) break;
    const set = byFeature.get(c.feature)?.scenarios[c.scenario];
    if (!set) continue;
    const ref = { feature: c.feature, scenario: c.scenario, version: set.version };
    if (covered.has(setKey(ref))) continue;
    if (questions + set.questions.length > MAX_QUESTIONS) continue;
    picked.push({ ...ref, activeDays: c.activeDays });
    questions += set.questions.length;
  }
  return picked;
}

/** FR-012 (Q5): the chosen sets as they are today, in every language, then the closing question (FR-004). */
export function buildSnapshot(picked: readonly PickedSet[], modules: readonly FeedbackModule[]): CheckinSnapshot {
  return {
    sets: picked.map((p) => {
      const m = modules.find((x) => x.feature === p.feature);
      const set = m?.scenarios[p.scenario];
      if (!m || !set || set.version !== p.version) throw new Error(`No question set ${setKey(p)}`);
      return { ...p, label: m.label, intro: set.intro, questions: set.questions };
    }),
    closing: CLOSING_QUESTION,
  };
}

/** The questions a check-in asks before the closing one (`checkin_created.question_count`). */
export const questionCount = (snapshot: CheckinSnapshot) => snapshot.sets.reduce((n, s) => n + s.questions.length, 0);
