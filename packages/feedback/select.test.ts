// Spec 081 FR-011: which sets a household is asked, against the real modules and a made-up one.
import { describe, expect, it } from 'vitest';
import { defineFeedback, type FeedbackModule, type SetRef } from './define';
import { FEEDBACK_MODULES } from './registry';
import { allSetKeys, buildSnapshot, MAX_QUESTIONS, parseSetKey, questionCount, selectSets, type FeatureScore } from './select';
import { t } from './text';
import type { Feature } from './features';

const TODAY = '2026-12-15';
const used = (feature: Feature, active_days: number, last_used_day = '2026-12-14'): FeatureScore => ({ feature, active_days, last_used_day });
const ALL: Feature[] = ['recipes', 'groceries', 'cooking_mode', 'calendar', 'reminders', 'assistant'];
const pick = (o: Partial<Parameters<typeof selectSets>[0]>) =>
  selectSets({ modules: FEEDBACK_MODULES, last14: [], prev14: [], seen: ALL, covered: [], today: TODAY, ...o }).map((s) => `${s.feature}.${s.scenario}`);
const moduleOf = (feature: Feature): FeedbackModule => {
  const m = FEEDBACK_MODULES.find((x) => x.feature === feature);
  if (!m) throw new Error(`No module for ${feature}`);
  return m;
};
const version = (feature: Feature, scenario: SetRef['scenario']): SetRef => ({ feature, scenario, version: 1 });

describe('selectSets', () => {
  it('spec 083 FR-007: forced sets first, in order, covered or not; the usual pick fills up', () => {
    const last14 = [used('cooking_mode', 8), used('recipes', 5)];
    expect(pick({ last14, forced: ['calendar.never_used'] })).toEqual(['calendar.never_used', 'cooking_mode.heavy']);
    expect(pick({ last14, forced: ['recipes.light', 'calendar.never_used', 'groceries.heavy'] })).toEqual(['recipes.light', 'calendar.never_used']);
    expect(pick({ last14, forced: ['recipes.light'], covered: [version('recipes', 'light')] })).toEqual(['recipes.light', 'cooking_mode.heavy']);
    // Never the same feature twice, and a key that isn't a set is left out.
    expect(pick({ last14, forced: ['cooking_mode.light', 'nope.heavy'] })).toEqual(['cooking_mode.light', 'recipes.heavy']);
  });

  it('spec 083 FR-007: ignoring coverage asks answered sets again', () => {
    const last14 = [used('cooking_mode', 8)];
    const covered = [version('cooking_mode', 'heavy')];
    expect(pick({ last14, covered })).toEqual([]);
    expect(pick({ last14, covered, ignoreCoverage: true })).toEqual(['cooking_mode.heavy']);
  });


  it('asks about the most used features, heavy from 4 active days, light below', () => {
    expect(pick({ last14: [used('recipes', 2), used('cooking_mode', 6)] })).toEqual(['cooking_mode.heavy', 'recipes.light']);
    expect(pick({ last14: [used('recipes', 4)] })).toEqual(['recipes.heavy']);
  });

  it('breaks a tie with the feature used last', () => {
    expect(pick({ last14: [used('recipes', 2, '2026-12-01'), used('reminders', 2, '2026-12-10')] })).toEqual(['reminders.light', 'recipes.light']);
  });

  it('SC-001: a covered set moves on to the next feature, without trying another scenario', () => {
    const last14 = [used('cooking_mode', 8), used('recipes', 5), used('reminders', 1)];
    expect(pick({ last14 })[0]).toBe('cooking_mode.heavy');
    expect(pick({ last14, covered: [version('cooking_mode', 'heavy')] })).toEqual(['recipes.heavy', 'reminders.light']);
  });

  it('asks again once a set has a new version (FR-006)', () => {
    const recipes = moduleOf('recipes');
    const light = recipes.scenarios.light;
    if (!light) throw new Error('recipes has a light set');
    const v2 = defineFeedback({ ...recipes, scenarios: { ...recipes.scenarios, light: { ...light, version: 2 } } });
    const covered = [version('recipes', 'light')];
    expect(pick({ last14: [used('recipes', 1)], covered })).toEqual([]);
    expect(selectSets({ modules: [v2], last14: [used('recipes', 1)], prev14: [], seen: ALL, covered, today: TODAY })).toEqual([
      { feature: 'recipes', scenario: 'light', version: 2, activeDays: 1 },
    ]);
  });

  it('SC-002: nothing used lately → lapsed, then never used', () => {
    expect(pick({ prev14: [used('groceries', 3, '2026-11-28')], seen: ['groceries', 'recipes', 'cooking_mode', 'calendar', 'reminders'] })).toEqual([
      'groceries.lapsed',
      'assistant.never_used',
    ]);
  });

  it('never used: oldest feature first, only 14 days after it shipped', () => {
    expect(pick({ seen: [] })).toEqual(['recipes.never_used', 'cooking_mode.never_used']);
    const fresh = defineFeedback({ ...moduleOf('recipes'), releasedAt: '2026-12-02' });
    expect(selectSets({ modules: [fresh], last14: [], prev14: [], seen: [], covered: [], today: TODAY })).toEqual([]);
    expect(selectSets({ modules: [fresh], last14: [], prev14: [], seen: [], covered: [], today: '2026-12-16' })).toHaveLength(1);
  });

  it('SC-003: a new module is picked with no other change', () => {
    const extra = defineFeedback({
      feature: 'assistant',
      label: t('New', 'Nouveau', 'Nuevo'),
      releasedAt: '2026-11-01',
      scenarios: { light: { version: 1, intro: t('a', 'a', 'a'), questions: [{ id: 'assistant.light.v1.x', type: 'yes_no', prompt: t('q', 'q', 'q') }] } },
    });
    const modules: FeedbackModule[] = [...FEEDBACK_MODULES.filter((m) => m.feature !== 'assistant'), extra];
    expect(selectSets({ modules, last14: [used('assistant', 1)], prev14: [], seen: ALL, covered: [], today: TODAY })[0]).toMatchObject({ feature: 'assistant', scenario: 'light' });
  });

  it('skips a feature whose module has no set for its scenario', () => {
    const only = defineFeedback({ ...moduleOf('recipes'), scenarios: { heavy: moduleOf('recipes').scenarios.heavy } });
    expect(selectSets({ modules: [only], last14: [used('recipes', 1)], prev14: [], seen: ALL, covered: [], today: TODAY })).toEqual([]);
  });

  it('SC-004: never more than 2 sets or 5 questions; a set too long is passed over for the next', () => {
    // cooking_mode.heavy and groceries.heavy have 3 questions each: the second waits, recipes.heavy (2) fits.
    const sets = selectSets({ modules: FEEDBACK_MODULES, last14: [used('cooking_mode', 9), used('groceries', 8), used('recipes', 7)], prev14: [], seen: ALL, covered: [], today: TODAY });
    expect(sets.map((s) => s.feature)).toEqual(['cooking_mode', 'recipes']);
    for (const last14 of [ALL.map((f, i) => used(f, 14 - i)), ALL.map((f) => used(f, 1))]) {
      const s = buildSnapshot(selectSets({ modules: FEEDBACK_MODULES, last14, prev14: [], seen: ALL, covered: [], today: TODAY }), FEEDBACK_MODULES);
      expect(s.sets.length).toBeLessThanOrEqual(2);
      expect(questionCount(s)).toBeLessThanOrEqual(MAX_QUESTIONS);
    }
  });

  it('returns nothing when everything is covered', () => {
    const covered = FEEDBACK_MODULES.flatMap((m) => Object.entries(m.scenarios).map(([scenario, s]) => ({ feature: m.feature, scenario, version: s.version }) as SetRef));
    expect(pick({ last14: ALL.map((f) => used(f, 5)), seen: [], covered })).toEqual([]);
  });
});

describe('buildSnapshot', () => {
  it('freezes the sets in every language, with the active days and the closing question last', () => {
    const s = buildSnapshot([{ feature: 'cooking_mode', scenario: 'heavy', version: 1, activeDays: 6 }], FEEDBACK_MODULES);
    expect(s.sets[0]).toMatchObject({ feature: 'cooking_mode', activeDays: 6, label: { en: 'Cooking mode', fr: 'Mode cuisine', es: 'Modo cocina' } });
    expect(s.sets[0]?.questions[0]?.id).toBe('cooking_mode.heavy.v1.timers');
    expect(s.closing.id).toBe('closing.v1.wish');
    expect(questionCount(s)).toBe(3);
  });

  it('refuses a version the module no longer has', () => {
    expect(() => buildSnapshot([{ feature: 'recipes', scenario: 'heavy', version: 9, activeDays: 4 }], FEEDBACK_MODULES)).toThrow();
  });
});

describe('set keys (spec 083)', () => {
  it('reads feature.scenario', () => {
    expect(parseSetKey('cooking_mode.heavy')).toEqual({ feature: 'cooking_mode', scenario: 'heavy' });
    expect(parseSetKey('cooking_mode.often')).toBeNull();
    expect(parseSetKey('cooking_mode.heavy.v1')).toBeNull();
  });

  it('lists every module scenario for the admin', () => {
    const keys = allSetKeys(FEEDBACK_MODULES);
    expect(keys).toContain('calendar.never_used');
    expect(keys.every((k) => parseSetKey(k) !== null)).toBe(true);
  });
});
