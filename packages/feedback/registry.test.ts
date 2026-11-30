// Spec 081 FR-005: every module is complete, translated and well formed, and every feature it asks
// about is recorded somewhere in the code base (079), so its scenarios can ever be picked.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AppLanguage } from '@cocon/schemas';
import { CLOSING_QUESTION } from './closing';
import { defineFeedback, FeedbackModule, Question, SCENARIOS, TEXT_TYPES, type Text } from './define';
import { FEATURES } from './features';
import { FEEDBACK_MODULES } from './registry';
import { MAX_QUESTIONS } from './select';

const root = join(import.meta.dirname, '..', '..');

/** Every text a question shows, with where it is, for the error message. */
function textsOf(q: Question): [string, Text][] {
  const out: [string, Text][] = [[`${q.id} prompt`, q.prompt]];
  if (q.hint) out.push([`${q.id} hint`, q.hint]);
  if (q.type === 'rating_5') q.options.forEach((l, i) => out.push([`${q.id} label ${i + 1}`, l]));
  if (q.type === 'single_choice' || q.type === 'multi_choice' || q.type === 'top_n') q.options.forEach((o) => out.push([`${q.id} option ${o.id}`, o.label]));
  return out;
}

const sets = FEEDBACK_MODULES.flatMap((m) => SCENARIOS.flatMap((s) => (m.scenarios[s] ? [{ m, scenario: s, set: m.scenarios[s] }] : [])));

describe('feedback modules', () => {
  it('parse against the module schema', () => {
    for (const m of FEEDBACK_MODULES) expect(() => FeedbackModule.parse(m), m.feature).not.toThrow();
    expect(() => Question.parse(CLOSING_QUESTION)).not.toThrow();
  });

  it('refuse a wrong feature key or question type at compile time (FR-003)', () => {
    const prompt = { en: 'q', fr: 'q', es: 'q' };
    // @ts-expect-error: not a feature key
    const noFeature = defineFeedback({ feature: 'menu', label: prompt, releasedAt: '2026-11-01', scenarios: {} });
    // @ts-expect-error: not a question type
    const noType = defineFeedback({ feature: 'recipes', label: prompt, releasedAt: '2026-11-01', scenarios: { light: { version: 1, intro: prompt, questions: [{ id: 'recipes.light.v1.x', type: 'slider', prompt }] } } });
    expect(() => FeedbackModule.parse(noFeature)).toThrow();
    expect(() => FeedbackModule.parse(noType)).toThrow();
  });

  it('cover every feature once', () => {
    expect(FEEDBACK_MODULES.map((m) => m.feature).sort()).toEqual([...FEATURES].sort());
  });

  it('have every text in every language', () => {
    const missing: string[] = [];
    const check = (where: string, text: Text) => {
      for (const l of AppLanguage.options) if (!text[l]?.trim()) missing.push(`${where} (${l})`);
    };
    for (const m of FEEDBACK_MODULES) check(`${m.feature} label`, m.label);
    for (const { m, scenario, set } of sets) {
      check(`${m.feature}.${scenario} intro`, set.intro);
      for (const q of set.questions) for (const [where, text] of textsOf(q)) check(where, text);
    }
    for (const [where, text] of textsOf(CLOSING_QUESTION)) check(where, text);
    expect(missing).toEqual([]);
  });

  it('use unique ids that name their feature, scenario and version', () => {
    const ids = sets.flatMap(({ set }) => set.questions.map((q) => q.id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).not.toContain(CLOSING_QUESTION.id);
    for (const { m, scenario, set } of sets)
      for (const q of set.questions) expect(q.id).toMatch(new RegExp(`^${m.feature}\\.${scenario}\\.v${set.version}\\.[a-z0-9_]+$`));
    expect(CLOSING_QUESTION.id).toBe('closing.v1.wish');
  });

  it('have unique option ids in each question', () => {
    for (const { set } of sets)
      for (const q of set.questions)
        if ('options' in q && q.type !== 'rating_5') expect(new Set(q.options.map((o) => o.id)).size, q.id).toBe(q.options.length);
  });

  it('put text questions last, and at most 3 questions in a set', () => {
    for (const { m, scenario, set } of sets) {
      const where = `${m.feature}.${scenario}`;
      expect(set.questions.length, where).toBeLessThanOrEqual(3);
      expect(set.questions.length, where).toBeLessThanOrEqual(MAX_QUESTIONS);
      const firstText = set.questions.findIndex((q) => TEXT_TYPES.includes(q.type));
      if (firstText >= 0) expect(set.questions.slice(firstText).every((q) => TEXT_TYPES.includes(q.type)), where).toBe(true);
    }
  });

  it('only show a question after an earlier one in the same set, on a value it can have', () => {
    for (const { set } of sets)
      set.questions.forEach((q, i) => {
        if (!q.showIf) return;
        const earlier = set.questions.slice(0, i).find((p) => p.id === q.showIf?.questionId);
        expect(earlier, `${q.id} showIf`).toBeDefined();
        if (earlier && 'equals' in q.showIf && earlier.type === 'yes_no') expect(typeof q.showIf.equals, q.id).toBe('boolean');
      });
  });

  it('only ask about features the code records (079: the app or a database trigger)', () => {
    const files = (dir: string, ext: RegExp): string[] =>
      readdirSync(dir).flatMap((name) => {
        if (name === 'node_modules' || name.startsWith('.')) return [];
        const path = join(dir, name);
        return statSync(path).isDirectory() ? files(path, ext) : ext.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
      });
    const recorded = new Set<string>();
    for (const f of files(join(root, 'apps', 'app'), /\.tsx?$/)) for (const [, k] of readFileSync(f, 'utf8').matchAll(/trackUsage\([^,()]+,\s*'(\w+)'/g)) recorded.add(String(k));
    for (const f of files(join(root, 'supabase', 'migrations'), /\.sql$/))
      for (const [, k] of readFileSync(f, 'utf8').matchAll(/_(?:track|record)_usage\('(\w+)'/g)) recorded.add(String(k));
    expect(FEEDBACK_MODULES.map((m) => m.feature).filter((f) => !recorded.has(f))).toEqual([]);
  });
});
