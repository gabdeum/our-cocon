// @vitest-environment node
// Spec 079: the app records what only it sees, fire-and-forget (SC-003), and the row lands for the
// signed-in member against local Supabase (skipped when it isn't running).
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '@cocon/schemas';
import { clientOptions as options, localSupabase, signInPerson, type Client } from '../test/local-supabase';
import { trackUsage } from './usage';

const offline = () => ({ from: () => ({ insert: () => Promise.reject(new TypeError('Network request failed')) }) }) as unknown as Client;

describe('trackUsage', () => {
  it('returns at once and never throws, offline or when the client throws (SC-003)', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    let at = 0;
    expect(trackUsage(offline(), 'cooking_mode', 'timer_started', () => at)).toBeUndefined();
    const broken = { from: () => { throw new Error('no client'); } } as unknown as Client;
    expect(() => trackUsage(broken, 'cooking_mode', 'timer_started', () => at)).not.toThrow();
    await new Promise((r) => setTimeout(r, 0));
    // Logged once a minute at most.
    expect(warn).toHaveBeenCalledTimes(1);
    at = 61_000;
    trackUsage(offline(), 'cooking_mode', 'timer_started', () => at);
    await new Promise((r) => setTimeout(r, 0));
    expect(warn).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });
});

const local = localSupabase();
if (!local && process.env.CI) throw new Error('Local Supabase must be running in CI for the usage integration test');

describe.skipIf(!local)('trackUsage against local Supabase', () => {
  const { url, anonKey, serviceKey } = local ?? { url: '', anonKey: '', serviceKey: '' };
  const admin = createClient<Database>(url, serviceKey, options);
  const run = randomUUID().slice(0, 8);
  const userIds: string[] = [];
  let alex: Client;
  let familyId: string;

  beforeAll(async () => {
    alex = await signInPerson(admin, url, anonKey, `usage-alex-${run}@example.com`, userIds);
    const fam = await alex.rpc('create_family', { family_name: 'Usage test', display_name: 'Alex' });
    if (fam.error) throw fam.error;
    familyId = fam.data;
  }, 30_000);

  afterAll(async () => {
    for (const id of userIds) await admin.auth.admin.deleteUser(id);
  });

  it('records the use for the member, who can read none of it', async () => {
    trackUsage(alex, 'calendar', 'opened');
    await vi.waitFor(async () => {
      const { data } = await admin.from('feature_usage_events').select('feature, action, via, member_id').eq('family_id', familyId);
      expect(data).toEqual([expect.objectContaining({ feature: 'calendar', action: 'opened', via: 'app' })]);
    });
    const read = await alex.from('feature_usage_events').select('id');
    expect(read.error?.code).toBe('42501');
  });
});
