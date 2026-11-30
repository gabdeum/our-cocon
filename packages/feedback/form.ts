import { z } from 'zod';
import type { AppLanguage } from '@cocon/schemas';
import { LONG_TEXT_MAX, SHORT_TEXT_MAX, TOP_N_DEFAULT, type CheckinSnapshot, type Feature, type Question, type Text } from './define';
import { en } from './words.en';
import { es } from './words.es';
import { fr } from './words.fr';

/**
 * Spec 082: the form's rules, shared by the app (the form) and the notifier (the push text). The
 * database checks answers the same way (`_checkin_answer_ok`).
 */

export const checkinWordsByLanguage = { en, fr, es } as const;
export type { CheckinWords } from './words.en';

/** One question as the form asks it. `intro` only on the first question of each set (FR-010). */
export interface CheckinStep {
  question: Question;
  /** The set's feature and label; null for the closing question. */
  feature: Feature | null;
  label: Text | null;
  intro: Text | null;
  activeDays: number;
  closing: boolean;
}

/** Every question of a check-in, in order, the closing one last. */
export function checkinSteps(snapshot: CheckinSnapshot): CheckinStep[] {
  return [
    ...snapshot.sets.flatMap((set) =>
      set.questions.map((question, i) => ({ question, feature: set.feature, label: set.label, intro: i === 0 ? set.intro : null, activeDays: set.activeDays, closing: false })),
    ),
    { question: snapshot.closing, feature: null, label: null, intro: null, activeDays: 0, closing: true },
  ];
}

/**
 * An answer, as `survey_responses.value` keeps it: a rating 1–5, an option id or `{ other }`, option
 * ids or `{ ids, other }` (multi_choice with "Other…"), yes/no, or text.
 */
export type Answer = number | boolean | string | string[] | { other: string } | { ids: string[]; other: string };
/** Each question's answer so far; null when it was skipped (seen, not answered). */
export type Answers = Readonly<Record<string, Answer | null>>;

export const OTHER_MAX = SHORT_TEXT_MAX;

/** What an answer to `q` may be (the same rules as the database's `_checkin_answer_ok`). */
export function answerSchema(q: Question): z.ZodType<Answer> {
  switch (q.type) {
    case 'rating_5':
      return z.int().min(1).max(5);
    case 'yes_no':
      return z.boolean();
    case 'short_text':
      return z.string().max(SHORT_TEXT_MAX);
    case 'long_text':
      return z.string().max(LONG_TEXT_MAX);
    case 'single_choice': {
      const id = z.enum(q.options.map((o) => o.id) as [string, ...string[]]);
      return q.other ? z.union([id, z.strictObject({ other: z.string().trim().min(1).max(OTHER_MAX) })]) : id;
    }
    case 'multi_choice':
    case 'top_n': {
      const ids = z
        .array(z.enum(q.options.map((o) => o.id) as [string, ...string[]]))
        .max(q.type === 'top_n' ? (q.max ?? TOP_N_DEFAULT) : q.options.length)
        .refine((a) => new Set(a).size === a.length);
      return q.type === 'multi_choice' && q.other ? z.union([ids.min(1), z.strictObject({ ids, other: z.string().trim().min(1).max(OTHER_MAX) })]) : ids.min(1);
    }
  }
}

/** The values an answer stands for, for `showIf`: a choice's ids, or the value itself. */
function valuesOf(a: Answer): (string | number | boolean)[] {
  if (Array.isArray(a)) return a;
  if (typeof a === 'object') return 'ids' in a ? [...a.ids, 'other'] : ['other'];
  return [a];
}

/** FR-002 / FR-011: whether a question is asked, given this member's earlier answers. */
export function isShown(q: Question, answers: Answers): boolean {
  if (!q.showIf) return true;
  const a = answers[q.showIf.questionId];
  if (a === undefined || a === null) return false;
  const values = valuesOf(a);
  return 'equals' in q.showIf ? values.includes(q.showIf.equals) : values.some((v) => typeof v !== 'boolean' && (q.showIf as { in: (string | number)[] }).in.includes(v));
}

/** The questions asked, given the answers so far. */
export const visibleSteps = (steps: readonly CheckinStep[], answers: Answers): CheckinStep[] => steps.filter((s) => isShown(s.question, answers));

/** SC-002: where reopening starts: the first question not seen yet, or the last one when all were. */
export function resumeIndex(steps: readonly CheckinStep[], answers: Answers): number {
  const i = steps.findIndex((s) => !(s.question.id in answers));
  return i === -1 ? Math.max(steps.length - 1, 0) : i;
}

/** Whether a question was answered (not skipped, and text not left empty). */
export const isAnswered = (a: Answer | null | undefined): boolean => a !== null && a !== undefined && a !== '' && !(Array.isArray(a) && a.length === 0);

/** The context line: the set's intro with `{activeDays}` filled in. */
export const introText = (intro: string, activeDays: number) => intro.replaceAll('{activeDays}', String(activeDays));

/** "Cooking mode and groceries": the check-in's features, the second in lower case. */
export function featureList(snapshot: Pick<CheckinSnapshot, 'sets'>, language: AppLanguage): string {
  const labels = snapshot.sets.map((s, i) => {
    const label = s.label[language];
    return i === 0 ? label : label.charAt(0).toLocaleLowerCase(language) + label.slice(1);
  });
  return labels.length > 1 ? `${labels.slice(0, -1).join(', ')} ${checkinWordsByLanguage[language].and} ${labels.at(-1)}` : (labels[0] ?? '');
}
