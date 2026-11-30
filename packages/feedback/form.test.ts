import { describe, expect, it } from 'vitest';
import { CLOSING_QUESTION } from './closing';
import { CheckinSnapshot, type Question } from './define';
import { answerSchema, checkinSteps, featureList, introText, isAnswered, isShown, resumeIndex, visibleSteps } from './form';
import { FEEDBACK_MODULES } from './registry';
import { buildSnapshot } from './select';

const t = (s: string) => ({ en: s, fr: s, es: s });
const single: Question = { id: 'recipes.heavy.v1.where', type: 'single_choice', prompt: t('Where?'), other: true, options: [{ id: 'paper', label: t('Paper') }, { id: 'phone', label: t('Phone') }] };
const followUp: Question = { id: 'recipes.heavy.v1.why', type: 'short_text', prompt: t('Why paper?'), showIf: { questionId: single.id, equals: 'paper' } };
const snapshot = CheckinSnapshot.parse({
  sets: [
    { feature: 'recipes', scenario: 'heavy', version: 1, label: t('Recipes'), intro: t('You used recipes on {activeDays} days'), activeDays: 5, questions: [single, followUp] },
    { feature: 'cooking_mode', scenario: 'never_used', version: 1, label: { en: 'Cooking mode', fr: 'Mode cuisine', es: 'Modo cocina' }, intro: t('Hi'), activeDays: 0,
      questions: [{ id: 'cooking_mode.never_used.v1.knew', type: 'yes_no', prompt: t('Did you know?') }] },
  ],
  closing: CLOSING_QUESTION,
});

describe('checkinSteps', () => {
  it('asks each set in order, its intro on its first question only, then the closing question', () => {
    const steps = checkinSteps(snapshot);
    expect(steps.map((s) => s.question.id)).toEqual(['recipes.heavy.v1.where', 'recipes.heavy.v1.why', 'cooking_mode.never_used.v1.knew', 'closing.v1.wish']);
    expect(steps.map((s) => s.intro !== null)).toEqual([true, false, true, false]);
    expect(steps.at(-1)?.closing).toBe(true);
  });
});

describe('showIf', () => {
  it('asks a follow-up only after the answer it depends on (the member’s own)', () => {
    const steps = checkinSteps(snapshot);
    expect(visibleSteps(steps, {})).toHaveLength(3);
    expect(visibleSteps(steps, { [single.id]: 'phone' })).toHaveLength(3);
    expect(visibleSteps(steps, { [single.id]: 'paper' })).toHaveLength(4);
    expect(isShown(followUp, { [single.id]: null })).toBe(false);
  });
  it('matches one of several, and choices in a list', () => {
    const q: Question = { ...followUp, showIf: { questionId: 'x', in: ['a', 'b'] } };
    expect(isShown(q, { x: ['c', 'b'] })).toBe(true);
    expect(isShown(q, { x: { ids: ['c'], other: 'z' } })).toBe(false);
  });
});

describe('resumeIndex (SC-002)', () => {
  const steps = checkinSteps(snapshot);
  it('starts at the first question not seen yet, a skipped one counting as seen', () => {
    expect(resumeIndex(steps, {})).toBe(0);
    expect(resumeIndex(visibleSteps(steps, { [single.id]: 'phone' }), { [single.id]: 'phone' })).toBe(1);
    expect(resumeIndex(steps, { [single.id]: 'paper', [followUp.id]: null })).toBe(2);
  });
  it('stays on the last question once every one was seen', () => {
    const all = Object.fromEntries(steps.map((s) => [s.question.id, null]));
    expect(resumeIndex(steps, all)).toBe(3);
  });
});

describe('answerSchema', () => {
  it('takes what each type allows', () => {
    const rating: Question = { id: 'r', type: 'rating_5', prompt: t('?'), options: [t('1'), t('2'), t('3'), t('4'), t('5')] };
    expect(answerSchema(rating).safeParse(4).success).toBe(true);
    expect(answerSchema(rating).safeParse(6).success).toBe(false);
    expect(answerSchema(single).safeParse('paper').success).toBe(true);
    expect(answerSchema(single).safeParse('car').success).toBe(false);
    expect(answerSchema(single).safeParse({ other: 'On the fridge' }).success).toBe(true);
    expect(answerSchema(single).safeParse({ other: ' ' }).success).toBe(false);
    const top: Question = { id: 'top', type: 'top_n', prompt: t('?'), options: [{ id: 'a', label: t('A') }, { id: 'b', label: t('B') }, { id: 'c', label: t('C') }] };
    expect(answerSchema(top).safeParse(['a', 'b']).success).toBe(true);
    expect(answerSchema(top).safeParse(['a', 'b', 'c']).success).toBe(false);
    expect(answerSchema(top).safeParse(['a', 'a']).success).toBe(false);
  });
  it('lets text be empty (SC-006) up to its limit', () => {
    expect(answerSchema(CLOSING_QUESTION).safeParse('').success).toBe(true);
    expect(answerSchema(CLOSING_QUESTION).safeParse('x'.repeat(1001)).success).toBe(false);
    expect(isAnswered('')).toBe(false);
    expect(isAnswered(null)).toBe(false);
    expect(isAnswered(false)).toBe(true);
  });
  it('accepts an answer to every starter question’s first option', () => {
    for (const m of FEEDBACK_MODULES)
      for (const set of Object.values(m.scenarios))
        for (const q of set.questions) {
          const sample = q.type === 'rating_5' ? 3 : q.type === 'yes_no' ? true : q.type === 'short_text' || q.type === 'long_text' ? 'ok' : q.type === 'single_choice' ? q.options[0]?.id : [q.options[0]?.id];
          expect(answerSchema(q).safeParse(sample).success, q.id).toBe(true);
        }
  });
});

describe('texts', () => {
  it('fills the intro and names the features in each language', () => {
    expect(introText('You used recipes on {activeDays} days', 6)).toBe('You used recipes on 6 days');
    expect(featureList(snapshot, 'en')).toBe('Recipes and cooking mode');
    expect(featureList(snapshot, 'fr')).toBe('Recipes et mode cuisine');
    expect(featureList(buildSnapshot([], FEEDBACK_MODULES), 'en')).toBe('');
  });
});
