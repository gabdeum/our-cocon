// @vitest-environment node
// Spec 080 SC-001 against local Supabase: joins that arrive together never pass the cap. The cap
// counts every household in the database, so the circle is first filled to 10 places left with
// throwaway founders; 11 households then join at once and exactly 10 get in (the same lock and
// count as 101 joins at 100 places). Everything made here is removed afterwards. Skipped with a
// notice when Supabase isn't running locally.
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import { FOUNDERS_CAP, type Database } from '@cocon/schemas';
import { clientOptions as options, localSupabase, signInPerson, type Client } from '../test/local-supabase';
import { familyApi } from './family';

const local = localSupabase();
if (!local && process.env.CI) throw new Error('Local Supabase must be running in CI for the founders integration test');
if (!local) console.warn('founders.integration.test.ts skipped: local Supabase is not running (pnpm dev starts it).');

const RACERS = 11;
const PLACES = 10;

describe.skipIf(!local)("the Founders' circle against local Supabase", () => {
  const { url, anonKey, serviceKey } = local ?? { url: '', anonKey: '', serviceKey: '' };
  const admin = createClient<Database>(url, serviceKey, options);
  const run = randomUUID().slice(0, 8);
  const userIds: string[] = [];
  const racers: { client: Client; familyId: string }[] = [];
  // Places this test takes, given back afterwards (the record outlives the households).
  const placeIds: string[] = [];

  const founders = async () => {
    const { count, error } = await admin.from('founders_places').select('family_id', { count: 'exact', head: true });
    if (error) throw error;
    return count ?? 0;
  };

  beforeAll(async () => {
    for (let i = 0; i < RACERS; i++) {
      const client = await signInPerson(admin, url, anonKey, `founders-${i}-${run}@example.com`, userIds);
      const created = await familyApi(client).createFamily(`Racers ${i}`, `Racer ${i}`);
      if (!created.ok) throw new Error(created.error);
      racers.push({ client, familyId: created.data });
      placeIds.push(created.data);
    }
    // FR-005: households join from their 7th day.
    const weekAgo = new Date(Date.now() - 8 * 86_400_000).toISOString();
    const aged = await admin.from('families').update({ created_at: weekAgo }).in('id', placeIds);
    if (aged.error) throw aged.error;
    // Throwaway places, so 10 are left.
    const fill = FOUNDERS_CAP - PLACES - (await founders());
    if (fill < 0) throw new Error(`This database already has more than ${FOUNDERS_CAP - PLACES} founders`);
    if (fill > 0) {
      const rows = Array.from({ length: fill }, () => ({ family_id: randomUUID() }));
      placeIds.push(...rows.map((r) => r.family_id));
      const { error } = await admin.from('founders_places').insert(rows);
      if (error) throw error;
    }
  }, 60_000);

  afterAll(async () => {
    for (const id of userIds) await admin.auth.admin.deleteUser(id);
    if (placeIds.length > 0) await admin.from('founders_places').delete().in('family_id', placeIds);
  });

  it('the cap in TypeScript is the database’s', async () => {
    const { data, error } = await admin.rpc('founders_cap');
    expect(error).toBeNull();
    expect(data).toBe(FOUNDERS_CAP);
  });

  it('SC-001: joins at once fill the last places exactly, and the rest are told it is full', async () => {
    const first = racers[0];
    if (!first) throw new Error('No households to race');
    expect(await familyApi(first.client).foundersPlacesLeft()).toEqual({ ok: true, data: PLACES });
    const results = await Promise.all(racers.map((r) => familyApi(r.client).joinFoundersCircle(r.familyId)));
    const joined = results.filter((r) => r.ok);
    const refused = results.filter((r) => !r.ok);
    expect(joined).toHaveLength(PLACES);
    expect(refused).toEqual([{ ok: false, error: 'founders_full' }]);
    // Each join saw a different number of places left: one at a time.
    expect(joined.map((r) => (r.ok ? r.data : -1)).sort((a, b) => a - b)).toEqual(Array.from({ length: PLACES }, (_, i) => i));
    expect(await founders()).toBe(FOUNDERS_CAP);
    expect(await familyApi(first.client).foundersPlacesLeft()).toEqual({ ok: true, data: 0 });
  });
});

// Spec 088: the onboarding Plan step joins on the family's first day (no 7-day wait), through the
// same lock and count: 3 new households race for the last 2 places, 2 get in and the third gets the
// free month with `full`. A joiner can't choose.
describe.skipIf(!local)('the onboarding Plan step against local Supabase', () => {
  const { url, anonKey, serviceKey } = local ?? { url: '', anonKey: '', serviceKey: '' };
  const admin = createClient<Database>(url, serviceKey, options);
  const run = randomUUID().slice(0, 8);
  const userIds: string[] = [];
  const owners: Client[] = [];
  const placeIds: string[] = [];
  let joiner: Client | undefined;

  beforeAll(async () => {
    for (let i = 0; i < 3; i++) {
      const client = await signInPerson(admin, url, anonKey, `plan-${i}-${run}@example.com`, userIds);
      const created = await familyApi(client).createFamily(`Plan ${i}`, `Owner ${i}`);
      if (!created.ok) throw new Error(created.error);
      owners.push(client);
      placeIds.push(created.data);
    }
    const first = owners[0];
    if (!first) throw new Error('No owner');
    const invite = await familyApi(first).currentInvite();
    if (!invite.ok) throw new Error(invite.error);
    joiner = await signInPerson(admin, url, anonKey, `plan-joiner-${run}@example.com`, userIds);
    const accepted = await familyApi(joiner).acceptInvite(invite.data.token, 'Léa');
    if (!accepted.ok) throw new Error(accepted.error);
    const { count, error } = await admin.from('founders_places').select('family_id', { count: 'exact', head: true });
    if (error) throw error;
    const fill = FOUNDERS_CAP - 2 - (count ?? 0);
    if (fill < 0) throw new Error(`This database already has more than ${FOUNDERS_CAP - 2} founders`);
    if (fill > 0) {
      const rows = Array.from({ length: fill }, () => ({ family_id: randomUUID() }));
      placeIds.push(...rows.map((r) => r.family_id));
      const inserted = await admin.from('founders_places').insert(rows);
      if (inserted.error) throw inserted.error;
    }
  }, 60_000);

  afterAll(async () => {
    for (const id of userIds) await admin.auth.admin.deleteUser(id);
    if (placeIds.length > 0) await admin.from('founders_places').delete().in('family_id', placeIds);
  });

  it('a joiner can’t choose (FR-004)', async () => {
    if (!joiner) throw new Error('No joiner');
    expect(await familyApi(joiner).choosePlan('founders')).toEqual({ ok: false, error: 'not_onboarding' });
  });

  it('new households join on day 0, never past the cap; the one too late gets the free month', async () => {
    const results = await Promise.all(owners.map((c) => familyApi(c).choosePlan('founders')));
    const chosen = results.map((r) => (r.ok ? r.data : null));
    expect(chosen.filter((c) => c?.track === 'founders').map((c) => c?.places_left).sort()).toEqual([0, 1]);
    expect(chosen.filter((c) => c?.track === 'standard')).toEqual([{ track: 'standard', places_left: 0, full: true }]);
    const { count } = await admin.from('founders_places').select('family_id', { count: 'exact', head: true });
    expect(count).toBe(FOUNDERS_CAP);
  });
});
