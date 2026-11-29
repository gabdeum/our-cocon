// Spec 079 against local Supabase: the usage job rolls up a family's day at 03:00 in its home time
// zone, from the app's own records and its writes, and running it again gives the same rows
// (SC-004). The clock is set. Skipped with a notice when Supabase isn't running locally.
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '@cocon/schemas';
import { clientOptions, localSupabase, signInPerson, type Client } from '../test/local';
import { createUsageJob } from './usage';

const local = localSupabase();
if (!local && process.env.CI) throw new Error('Local Supabase must be running in CI for the usage integration test');
if (!local) console.warn('usage.integration.test.ts skipped: local Supabase is not running (pnpm dev starts it).');

describe.skipIf(!local)('feature usage roll-up against local Supabase', () => {
  const { url, anonKey, serviceKey } = local ?? { url: '', anonKey: '', serviceKey: '' };
  const admin = createClient<Database>(url, serviceKey, clientOptions);
  const run = randomUUID().slice(0, 8);
  const userIds: string[] = [];
  let gabriel: Client;
  let familyId: string;
  let now = new Date();
  const daily = async () =>
    (await admin.from('feature_usage_daily').select('feature, day, active_members, events').eq('family_id', familyId).order('feature')).data;

  beforeAll(async () => {
    gabriel = await signInPerson(admin, url, anonKey, `usage-gabriel-${run}@example.com`, userIds);
    const fam = await gabriel.rpc('create_family', { family_name: 'Usage test', display_name: 'Gabriel' });
    if (fam.error) throw fam.error;
    familyId = fam.data;
    const tz = await gabriel.rpc('claim_home_time_zone', { tz: 'Asia/Tokyo' });
    if (tz.error) throw tz.error;
    // Today, in Tokyo: the calendar opened and the recipes viewed, an onion added.
    for (const [feature, action] of [['calendar', 'opened'], ['recipes', 'viewed']] as const) {
      const r = await gabriel.from('feature_usage_events').insert({ feature, action });
      if (r.error) throw r.error;
    }
    const g = await gabriel.from('grocery_items').insert({ family_id: familyId, name: 'Onions' });
    if (g.error) throw g.error;
  }, 30_000);

  afterAll(async () => {
    for (const id of userIds) await admin.auth.admin.deleteUser(id);
  });

  it('rolls up the day at 03:00 in Tokyo, once, and again gives the same rows', async () => {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tokyo' }).format(new Date());
    const job = createUsageJob(admin, () => now, familyId);
    // 02:59 tomorrow in Tokyo: today isn't over yet.
    now = new Date(`${today}T02:59:00+09:00`);
    now.setUTCDate(now.getUTCDate() + 1);
    await job.run();
    expect(await daily()).toEqual([]);
    now = new Date(now.getTime() + 60_000);
    expect(await job.run()).toBe('1 family rolled up');
    const rows = [
      { feature: 'groceries', day: today, active_members: 1, events: 1 },
      { feature: 'calendar', day: today, active_members: 1, events: 1 },
      { feature: 'recipes', day: today, active_members: 1, events: 1 },
    ];
    expect(await daily()).toEqual(expect.arrayContaining(rows));
    expect(await job.run()).toBeNull();
    const reset = await admin.from('feature_usage_rollups').delete().eq('family_id', familyId);
    if (reset.error) throw reset.error;
    expect(await job.run()).toBe('1 family rolled up');
    expect(await daily()).toHaveLength(3);
    expect(await daily()).toEqual(expect.arrayContaining(rows));
  });
});
