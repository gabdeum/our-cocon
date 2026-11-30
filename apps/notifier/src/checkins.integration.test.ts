// Spec 081 against local Supabase: the checkins job creates one check-in per founder household from
// 09:00 home time, from the features it used most, never a set it answered (SC-001), lapsed and
// never-used sets for a quiet household (SC-002), at most 5 questions plus the closing one (SC-004),
// nothing for a household outside the circle (SC-005), and tries once a day when nothing is left.
// The clock is set; usage and founders are written with the service role.
// Skipped with a notice when Supabase isn't running locally.
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import { CheckinSnapshot, FEEDBACK_MODULES, type Feature } from '@cocon/feedback';
import { createTracker, type Database } from '@cocon/schemas';
import { clientOptions, localSupabase, signInPerson, type Client } from '../test/local';
import { createCheckinJob } from './checkins';

const local = localSupabase();
if (!local && process.env.CI) throw new Error('Local Supabase must be running in CI for the checkins integration test');
if (!local) console.warn('checkins.integration.test.ts skipped: local Supabase is not running (pnpm dev starts it).');

const JOINED = '2027-03-01T10:00:00Z';

describe.skipIf(!local)('check-ins against local Supabase', () => {
  const { url, anonKey, serviceKey } = local ?? { url: '', anonKey: '', serviceKey: '' };
  const admin = createClient<Database>(url, serviceKey, clientOptions);
  const run = randomUUID().slice(0, 8);
  const userIds: string[] = [];
  const families: Record<string, { family: string; member: string }> = {};
  const tracked: { family: string; event: string; props: Record<string, unknown> }[] = [];
  const logged: string[] = [];
  const fam = (name: string) => {
    const f = families[name];
    if (!f) throw new Error(`No household ${name}`);
    return f;
  };
  /** The nth item, failing the test when it isn't there. */
  const nth = <T,>(list: readonly T[], i: number): T => {
    const item = list[i];
    if (item === undefined) throw new Error(`No item ${i}`);
    return item;
  };

  const analytics = (family: string) =>
    createTracker({ capture: (event, props) => tracked.push({ family, event, props }), identify: () => undefined, group: () => undefined, reset: () => undefined });
  const tick = (name: string, at: string) => createCheckinJob(admin, analytics, () => new Date(at), (l) => logged.push(l), FEEDBACK_MODULES, [fam(name).family]).run();
  const instances = async (name: string) => {
    const { data, error } = await admin.from('survey_instances').select('sets, snapshot, status, source, expires_at').eq('family_id', fam(name).family).order('created_at');
    if (error) throw error;
    return data;
  };
  const setNames = (sets: unknown) => (sets as { feature: string; scenario: string }[]).map((s) => `${s.feature}.${s.scenario}`);
  const use = async (name: string, feature: Feature, days: string[]) => {
    const { family, member } = fam(name);
    const { error } = await admin.from('feature_usage_days').insert(days.map((day) => ({ family_id: family, member_id: member, feature, day })));
    if (error) throw error;
  };
  const days = (from: string, n: number) =>
    Array.from({ length: n }, (_, i) => {
      const d = new Date(`${from}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() + i);
      return d.toISOString().slice(0, 10);
    });

  /** A person with their own family; a founder since JOINED unless `founder` is false. */
  async function household(name: string, founder = true, tz?: string): Promise<Client> {
    const client = await signInPerson(admin, url, anonKey, `checkins-${name}-${run}@example.com`, userIds);
    const fam = await client.rpc('create_family', { family_name: `Checkins ${name}`, display_name: name });
    if (fam.error) throw fam.error;
    const me = await admin.from('members').select('id, family_id').eq('user_id', nth(userIds, userIds.length - 1)).single();
    if (me.error) throw me.error;
    families[name] = { family: me.data.family_id, member: me.data.id };
    if (tz) {
      const set = await client.rpc('claim_home_time_zone', { tz });
      if (set.error) throw set.error;
    }
    if (founder) {
      const joined = await admin.from('families').update({ founders_joined_at: JOINED }).eq('id', me.data.family_id);
      if (joined.error) throw joined.error;
    }
    return client;
  }

  beforeAll(async () => {
    await household('gabriel', true, 'Europe/Paris');
    await household('lea');
    await household('noor');
    await household('sam', false);
    await household('kim');
    // Gabriel cooks a lot and opened two recipes; Léa used groceries only before the last 14 days.
    await use('gabriel', 'cooking_mode', days('2027-03-01', 6));
    await use('gabriel', 'recipes', ['2027-03-08', '2027-03-09']);
    await use('lea', 'groceries', ['2027-02-20']);
    // Noor answered every set there is.
    const covered = FEEDBACK_MODULES.flatMap((m) =>
      Object.entries(m.scenarios).map(([scenario, s]) => ({ family_id: fam('noor').family, feature: m.feature, scenario, version: s.version })),
    );
    const cover = await admin.from('survey_coverage').insert(covered);
    if (cover.error) throw cover.error;
    await use('sam', 'cooking_mode', days('2027-03-01', 6));
  }, 60_000);

  afterAll(async () => {
    for (const f of Object.values(families)) await admin.from('families').delete().eq('id', f.family);
    for (const id of userIds) await admin.auth.admin.deleteUser(id);
  });

  beforeEach(() => {
    tracked.length = 0;
    logged.length = 0;
  });

  it('FR-010: nothing before 09:00 home time', async () => {
    await tick('gabriel', '2027-03-10T07:59:00Z'); // 08:59 in Paris
    expect(await instances('gabriel')).toEqual([]);
  });

  it('creates the check-in from the most used features, ≤ 5 questions plus the closing one (SC-004)', async () => {
    expect(await tick('gabriel', '2027-03-10T08:00:00Z')).toBe('1 created');
    const all = await instances('gabriel');
    expect(all).toHaveLength(1);
    const first = nth(all, 0);
    expect(first).toMatchObject({ status: 'open', source: 'auto', expires_at: expect.stringMatching(/^2027-03-17T08:00:00/) });
    expect(setNames(first.sets)).toEqual(['cooking_mode.heavy', 'recipes.light']);
    const snapshot = CheckinSnapshot.parse(first.snapshot);
    expect(nth(snapshot.sets, 0)).toMatchObject({ activeDays: 6, label: { en: 'Cooking mode', fr: 'Mode cuisine', es: 'Modo cocina' } });
    expect(snapshot.sets.reduce((n, s) => n + s.questions.length, 0)).toBeLessThanOrEqual(5);
    expect(snapshot.closing.id).toBe('closing.v1.wish');
    expect(tracked).toEqual([{ family: fam('gabriel').family, event: 'checkin_created', props: { sets: ['cooking_mode.heavy', 'recipes.light'], question_count: 5, source: 'auto' } }]);
  });

  it('never two at once, nor twice in a day', async () => {
    expect(await tick('gabriel', '2027-03-10T15:00:00Z')).toBeNull();
    expect(await tick('gabriel', '2027-03-16T08:00:00Z')).toBeNull();
    expect(await instances('gabriel')).toHaveLength(1);
    expect(tracked).toEqual([]);
  });

  it('SC-001: 14 days later, the next feature, though cooking mode is still the most used', async () => {
    // Someone answered the cooking-mode questions (082 records this on the first answer).
    const cover = await admin.from('survey_coverage').insert({ family_id: fam('gabriel').family, feature: 'cooking_mode', scenario: 'heavy', version: 1 });
    if (cover.error) throw cover.error;
    await use('gabriel', 'cooking_mode', days('2027-03-11', 8));
    await use('gabriel', 'recipes', ['2027-03-20']);
    expect(await tick('gabriel', '2027-03-24T07:00:00Z')).toBe('1 expired'); // 08:00 in Paris
    expect(await tick('gabriel', '2027-03-24T08:00:00Z')).toBe('1 created');
    const all = await instances('gabriel');
    expect(nth(all, 0).status).toBe('expired');
    // recipes.light expired unanswered once: it may be asked again (FR-013). Never-used groceries comes next.
    expect(setNames(nth(all, 1).sets)).toEqual(['recipes.light', 'groceries.never_used']);
  });

  it('SC-002: a household that used nothing lately gets lapsed and never-used sets', async () => {
    expect(await tick('lea', '2027-03-10T09:00:00Z')).toBe('1 created');
    expect(setNames(nth(await instances('lea'), 0).sets)).toEqual(['groceries.lapsed', 'recipes.never_used']);
  });

  it('SC-005: a household outside the circle never gets one', async () => {
    expect(await tick('sam', '2027-03-10T09:00:00Z')).toBeNull();
    expect(await instances('sam')).toEqual([]);
  });

  it('FR-011 step 6: nothing left to ask creates nothing, and waits for the next day', async () => {
    expect(await tick('noor', '2027-03-10T09:00:00Z')).toBe('1 with nothing left');
    expect(tracked).toEqual([{ family: fam('noor').family, event: 'checkin_skipped_nothing_left', props: {} }]);
    expect(await tick('noor', '2027-03-10T09:01:00Z')).toBeNull();
    expect(await tick('noor', '2027-03-11T09:00:00Z')).toBe('1 with nothing left');
    expect(await instances('noor')).toEqual([]);
  });

  it('one household failing is logged and the others still get theirs', async () => {
    // Usage can't be read for Noor: logged and counted; Kim, due the same minute, gets hers.
    const failing = Object.assign(Object.create(admin) as typeof admin, {
      rpc: ((fn: string, args: { p_family?: string }) =>
        fn === 'feature_usage_seen' && args.p_family === fam('noor').family
          ? Promise.resolve({ data: null, error: { message: 'boom' } })
          : admin.rpc(fn as never, args as never)) as unknown as typeof admin.rpc,
    });
    const at = '2027-03-12T09:00:00Z';
    const job = createCheckinJob(failing, analytics, () => new Date(at), (l) => logged.push(l), FEEDBACK_MODULES, [fam('noor').family, fam('kim').family]);
    expect(await job.run()).toBe('1 created, 1 failed');
    expect(logged).toEqual([`checkins: family ${fam('noor').family} failed: boom`]);
    expect(await instances('kim')).toHaveLength(1);
    // Noor is still marked as looked at today: not retried every minute.
    expect(await tick('noor', '2027-03-12T09:01:00Z')).toBeNull();
  });
});
