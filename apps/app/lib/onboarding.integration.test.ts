// @vitest-environment node
// Spec 084 against local Supabase, through the app's family functions and the gate: US1 (Gabriel
// creates The Martin Cocon with his colour and lands on Settings), US2 (Léa joins from his link as
// "Can edit", lands on About you, can't take his colour), US4 (the step is kept for another device)
// and US1.3 (finishing for good). Skipped with a notice when Supabase isn't running locally.
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '@cocon/schemas';
import { clientOptions as options, localSupabase, signInPerson, type Client } from '../test/local-supabase';
import { familyApi } from './family';
import { gateRedirect } from './session';

const local = localSupabase();
if (!local && process.env.CI) throw new Error('Local Supabase must be running in CI for the onboarding integration test');
if (!local) console.warn('onboarding.integration.test.ts skipped: local Supabase is not running (pnpm dev starts it).');

describe.skipIf(!local)('onboarding, against local Supabase', () => {
  const { url, anonKey, serviceKey } = local ?? { url: '', anonKey: '', serviceKey: '' };
  const admin = createClient<Database>(url, serviceKey, options);
  const run = randomUUID().slice(0, 8);
  const userIds: string[] = [];
  let gabriel: Client;
  let lea: Client;

  const person = (name: string) => signInPerson(admin, url, anonKey, `onboarding-${name}-${run}@example.com`, userIds);
  const me = async (client: Client) => {
    const { data: auth } = await client.auth.getUser();
    const { data, error } = await client.from('members').select('*').eq('user_id', auth.user?.id ?? '').single();
    if (error) throw error;
    return data;
  };

  beforeAll(async () => {
    [gabriel, lea] = await Promise.all([person('gabriel'), person('lea')]);
  });

  afterAll(async () => {
    for (const id of userIds) await admin.auth.admin.deleteUser(id);
  });

  it('US1: the family is made on Name your Cocon with the colour from About you', async () => {
    const made = await familyApi(gabriel).createFamily('The Martin Cocon', 'Gabriel', 'sky');
    expect(made.ok).toBe(true);
    const row = await me(gabriel);
    expect(row).toMatchObject({ role: 'owner', color: 'sky', onboarding_step: 'settings', onboarding_completed_at: null });
    // Any page opens the saved step.
    expect(gateRedirect('ready', ['(tabs)'], undefined, row.onboarding_step)).toBe('/onboarding/settings');
  });

  it('US2 (and spec 086 US2): Léa types the code, joins as "Can edit" and starts on About you; his colour is taken', async () => {
    const invite = await familyApi(gabriel).currentInvite();
    if (!invite.ok) throw new Error(invite.error);
    const status = await familyApi(lea).inviteStatus(invite.data.token);
    expect(status.ok && status.data.status === 'valid' && status.data.members).toEqual([{ name: 'Gabriel', color: 'sky' }]);
    const found = await familyApi(lea).lookupInvite(invite.data.code);
    if (!found.ok || found.data.status !== 'found') throw new Error('code not found');
    expect(found.data).toMatchObject({ token: invite.data.token, family_name: 'The Martin Cocon', members: [{ name: 'Gabriel', color: 'sky' }] });
    expect((await familyApi(lea).acceptInvite(found.data.token, 'Léa')).ok).toBe(true);
    const row = await me(lea);
    expect(row).toMatchObject({ role: 'editor', onboarding_step: 'about-you', onboarding_completed_at: null });
    const taken = await familyApi(lea).setMemberColor(row.id, 'sky');
    expect(taken).toEqual({ ok: false, error: 'color_taken' });
    expect((await familyApi(lea).setMemberColor(row.id, 'rose')).ok).toBe(true);
  });

  it('spec 085 FR-008/FR-009: "Looks good" saves the settings and the step in one write; a joiner leaves the family\'s alone', async () => {
    expect((await familyApi(gabriel).saveOnboardingSettings({ timeFormat: '12h', weekStart: 'monday', units: 'metric', storeProfile: 'eu' })).ok).toBe(true);
    const { data: cal } = await gabriel.from('member_calendar_settings').select('time_format, week_start').single();
    expect(cal).toEqual({ time_format: '12h', week_start: 'monday' });
    expect((await me(gabriel)).onboarding_step).toBe('assistant');
    expect((await familyApi(lea).saveOnboardingSettings({ timeFormat: '24h', weekStart: 'sunday', units: 'imperial' })).ok).toBe(true);
    expect((await familyApi(lea).saveOnboardingSettings({ timeFormat: '24h', weekStart: 'sunday', units: 'imperial', storeProfile: 'us' })).ok).toBe(false);
    const { data: family } = await lea.from('family_settings').select('store_profile, units').single();
    expect(family).toEqual({ store_profile: 'eu', units: 'metric' });
    const { data: mine } = await lea.from('member_recipe_settings').select('units').single();
    expect(mine).toEqual({ units: 'imperial' });
    expect((await me(lea)).onboarding_step).toBe('join-assistant');
  });

  it('US4 and US1.3: the step is kept for any device, and finishing is for good', async () => {
    const g = familyApi(gabriel);
    expect((await g.setOnboardingStep('assistant')).ok).toBe(true);
    expect((await me(gabriel)).onboarding_step).toBe('assistant');
    expect((await g.setOnboardingStep('invite', true)).ok).toBe(true);
    const done = await me(gabriel);
    expect(done.onboarding_completed_at).not.toBeNull();
    expect(gateRedirect('ready', ['onboarding', 'invite'], undefined, null)).toBe('/');
  });

  it('back on step 2 renames the family instead of making another', async () => {
    expect((await familyApi(gabriel).renameFamily('The Dupont Cocon')).ok).toBe(true);
    const { data } = await gabriel.from('families').select('name');
    expect(data).toEqual([{ name: 'The Dupont Cocon' }]);
    expect((await familyApi(lea).renameFamily('Mine')).ok).toBe(false);
  });
});
