// Spec 082 against local Supabase: a check-in's push goes to each member asked once it's made, in
// their language, held through their quiet hours (FR-015); a second one on day 3 at 18:00 home time
// only for whoever hasn't sent it (FR-016); never more than two (SC-004); not to a phone with
// reminders off. The clock is set; the check-in is made with the service role, as the notifier does.
// Skipped with a notice when Supabase isn't running locally.
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import { buildSnapshot, FEEDBACK_MODULES, type Feature } from '@cocon/feedback';
import { createNotifier } from '@cocon/notify';
import type { Database, Json } from '@cocon/schemas';
import { clientOptions, localSupabase, signInPerson, type Client } from '../test/local';
import { createCheckinPushJob } from './checkin-pushes';

const local = localSupabase();
if (!local && process.env.CI) throw new Error('Local Supabase must be running in CI for the check-in pushes integration test');
if (!local) console.warn('checkin-pushes.integration.test.ts skipped: local Supabase is not running (pnpm dev starts it).');

// Monday 5 April 2027, 23:30 in Paris: inside everyone's quiet hours.
const MADE = '2027-04-05T21:30:00Z';

describe.skipIf(!local)('check-in pushes against local Supabase', () => {
  const { url, anonKey, serviceKey } = local ?? { url: '', anonKey: '', serviceKey: '' };
  const admin = createClient<Database>(url, serviceKey, clientOptions);
  const run = randomUUID().slice(0, 8);
  const userIds: string[] = [];
  const ids: Record<string, string> = {};
  let gabriel: Client;
  let eva: Client;
  const token = (name: string) => `ExponentPushToken[${name}${run}]`;
  type Sent = { to: string; title: string; body: string; data: { kind: string; route: string } };
  let sent: Sent[] = [];
  let now = new Date();

  const fetch = (async (_: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as Sent[];
    sent.push(...body.filter((m) => m.to.endsWith(`${run}]`)));
    return new Response(JSON.stringify({ data: body.map((m) => ({ status: 'ok', id: `ticket-${m.to}` })) }));
  }) as unknown as typeof globalThis.fetch;
  const tick = async (at: string) => {
    sent = [];
    now = new Date(at);
    await createCheckinPushJob(admin, createNotifier(admin, { fetch }, () => now), () => now, [ids.family as string]).run();
    return sent.map((m) => [m.to, m.title, m.body]);
  };
  const register = async (client: Client, name: string, prefs: Json = {}) => {
    const { error } = await client.rpc('register_push_device', { p_device_id: `${name}-${run}-device`, p_platform: 'ios', p_token: token(name), p_prefs: prefs, p_app_version: '1.0.0' });
    if (error) throw error;
  };

  beforeAll(async () => {
    gabriel = await signInPerson(admin, url, anonKey, `checkin-push-gabriel-${run}@example.com`, userIds);
    const family = await gabriel.rpc('create_family', { family_name: 'Check-in pushes', display_name: 'Gabriel' });
    if (family.error) throw family.error;
    const invite = await gabriel.rpc('create_invite', {});
    if (invite.error) throw invite.error;
    eva = await signInPerson(admin, url, anonKey, `checkin-push-eva-${run}@example.com`, userIds);
    const joined = await eva.rpc('accept_invite', { token: invite.data, display_name: 'Eva' });
    if (joined.error) throw joined.error;
    const me = await admin.from('members').select('id, family_id').eq('user_id', userIds[0] as string).single();
    if (me.error) throw me.error;
    ids.family = me.data.family_id;
    const tz = await gabriel.rpc('claim_home_time_zone', { tz: 'Europe/Paris' });
    if (tz.error) throw tz.error;
    // Gabriel reads the app in French; Eva's quiet hours run until 10:00 and her iPad has reminders off.
    const fr = await admin.from('members').update({ language: 'fr' }).eq('id', me.data.id);
    if (fr.error) throw fr.error;
    const quiet = await eva.from('member_calendar_settings').insert({ family_id: ids.family, quiet_from: '22:00', quiet_to: '10:00' });
    if (quiet.error) throw quiet.error;
    await register(gabriel, 'gabriel');
    await register(eva, 'eva');
    await register(eva, 'evaipad', { todo_on: false });
    const founder = await admin.from('families').update({ founders_joined_at: '2027-03-01T10:00:00Z' }).eq('id', ids.family);
    if (founder.error) throw founder.error;
    const heavy = (feature: Feature) => {
      const set = FEEDBACK_MODULES.find((m) => m.feature === feature)?.scenarios.heavy;
      if (!set) throw new Error(`No heavy set for ${feature}`);
      return { feature, scenario: 'heavy', version: set.version, activeDays: 6 } as const;
    };
    const picked = [heavy('cooking_mode'), heavy('groceries')];
    const made = await admin.rpc('create_survey_instance', {
      p_family: ids.family,
      p_sets: picked.map(({ feature, scenario, version }) => ({ feature, scenario, version })),
      p_snapshot: buildSnapshot(picked, FEEDBACK_MODULES) as unknown as Json,
      p_source: 'auto',
      p_now: MADE,
    });
    if (made.error) throw made.error;
    ids.instance = made.data;
  }, 30_000);

  afterAll(async () => {
    if (ids.family) await admin.from('families').delete().eq('id', ids.family);
    for (const id of userIds) await admin.auth.admin.deleteUser(id);
  });

  it('FR-015: held through quiet hours, then once to each member, in their language, opening the form', async () => {
    expect(await tick(MADE)).toEqual([]);
    expect(await tick('2027-04-06T05:00:00Z')).toEqual([[token('gabriel'), 'Vous avez 1 minute ?', 'Le point de votre famille est prêt : Mode cuisine et courses.']]);
    expect(sent[0]?.data).toEqual({ kind: 'checkin', route: `/checkin/${ids.instance}?entry=push` });
    expect(await tick('2027-04-06T07:59:00Z')).toEqual([]);
    expect(await tick('2027-04-06T08:00:00Z')).toEqual([[token('eva'), 'Got 1 minute?', 'Your family check-in is ready: Cooking mode and groceries.']]);
    expect(await tick('2027-04-06T12:00:00Z')).toEqual([]);
  });

  it('FR-016 / SC-004: day 3 at 18:00, once, only for whoever hasn’t sent it', async () => {
    const sentIt = await eva.rpc('submit_checkin', { p_instance: ids.instance as string });
    if (sentIt.error) throw sentIt.error;
    expect(await tick('2027-04-08T15:59:00Z')).toEqual([]);
    expect(await tick('2027-04-08T16:00:00Z')).toEqual([[token('gabriel'), 'Vous avez 1 minute ?', 'Votre point se termine dans 4 jours. Il prend environ 2 minutes.']]);
    expect(await tick('2027-04-09T16:00:00Z')).toEqual([]);
    const { data } = await admin.from('notification_log').select('member_id').eq('family_id', ids.family as string).eq('kind', 'checkin');
    expect(data).toHaveLength(3);
  });
});
