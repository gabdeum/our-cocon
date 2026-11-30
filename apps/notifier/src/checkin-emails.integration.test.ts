// Spec 083 against local Supabase: the app admin's "Send now" gives an override check-in on the
// next minute, with the sets asked first (SC-003); each member asked gets one email, in their
// language, linking to the check-in (SC-001) and to the unsubscribe; Resend failing is tried 3
// more times then logged; unsubscribing stops the next check-in's email, not its reminder or push
// (SC-002); a non-admin can't send one. Emails go to a fake mailer.
// Skipped with a notice when Supabase isn't running locally.
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import { FEEDBACK_MODULES } from '@cocon/feedback';
import { createTracker, type Database } from '@cocon/schemas';
import { clientOptions, localSupabase, signInPerson, type Client } from '../test/local';
import { createCheckinEmailJob, RETRY_DELAYS_MS } from './checkin-emails';
import { createCheckinJob } from './checkins';
import type { Mail, Mailer } from './mail';

const local = localSupabase();
if (!local && process.env.CI) throw new Error('Local Supabase must be running in CI for the check-in email integration test');
if (!local) console.warn('checkin-emails.integration.test.ts skipped: local Supabase is not running (pnpm dev starts it).');

const APP = 'https://app.example.test';
const API = 'https://api.example.test';

describe.skipIf(!local)('check-in emails and the admin override against local Supabase', () => {
  const { url, anonKey, serviceKey } = local ?? { url: '', anonKey: '', serviceKey: '' };
  const admin = createClient<Database>(url, serviceKey, clientOptions);
  const run = randomUUID().slice(0, 8);
  const userIds: string[] = [];
  const families: Record<string, { family: string; member: string; client: Client; email: string }> = {};
  const tracked: { family: string; event: string; props: Record<string, unknown> }[] = [];
  const logged: string[] = [];
  const sent: Mail[] = [];
  const waits: number[] = [];
  const fam = (name: string) => {
    const f = families[name];
    if (!f) throw new Error(`No household ${name}`);
    return f;
  };
  const ids = () => Object.values(families).map((f) => f.family);

  const analytics = (family: string) =>
    createTracker({ capture: (event, props) => tracked.push({ family, event, props }), identify: () => undefined, group: () => undefined, reset: () => undefined });
  const okMailer: Mailer = { send: async (mail) => void sent.push(mail) };
  const emailJob = (mailer: Mailer = okMailer) =>
    createCheckinEmailJob({ db: admin, mailer, analytics, appUrl: APP, publicApiUrl: API, log: (l) => logged.push(l), sleep: async (ms) => void waits.push(ms), onlyFamilies: ids() });
  const checkinTick = (name: string) => createCheckinJob(admin, analytics, () => new Date(), (l) => logged.push(l), FEEDBACK_MODULES, [fam(name).family]).run();
  const openInstance = async (name: string) => {
    const { data, error } = await admin.from('survey_instances').select('id, sets, source').eq('family_id', fam(name).family).eq('status', 'open').single();
    if (error) throw error;
    return data;
  };
  const recipient = async (name: string, instance: string) => {
    const { data, error } = await admin.from('survey_recipients').select('emailed_at, unsubscribe_token').eq('instance_id', instance).eq('member_id', fam(name).member).single();
    if (error) throw error;
    return data;
  };

  /** A founder with their own family. */
  async function household(name: string, language?: 'fr') {
    const email = `checkin-emails-${name}-${run}@example.com`;
    const client = await signInPerson(admin, url, anonKey, email, userIds);
    const made = await client.rpc('create_family', { family_name: `Emails ${name}`, display_name: name });
    if (made.error) throw made.error;
    const me = await admin.from('members').select('id, family_id').eq('user_id', userIds.at(-1) ?? '').single();
    if (me.error) throw me.error;
    if (language) {
      const set = await admin.from('members').update({ language }).eq('id', me.data.id);
      if (set.error) throw set.error;
    }
    const joined = await admin.from('families').update({ founders_joined_at: new Date(Date.now() - 20 * 86_400_000).toISOString() }).eq('id', me.data.family_id);
    if (joined.error) throw joined.error;
    families[name] = { family: me.data.family_id, member: me.data.id, client, email };
  }

  beforeAll(async () => {
    await household('gabriel');
    await household('lea', 'fr');
    const made = await admin.from('app_admins').insert({ user_id: userIds[0] ?? '' });
    if (made.error) throw made.error;
  }, 60_000);

  afterAll(async () => {
    for (const f of Object.values(families)) await admin.from('families').delete().eq('id', f.family);
    for (const id of userIds) await admin.auth.admin.deleteUser(id);
  });

  beforeEach(() => {
    tracked.length = 0;
    logged.length = 0;
    sent.length = 0;
    waits.length = 0;
  });

  it('SC-005: a non-admin can neither send one nor read the override', async () => {
    const send = await fam('lea').client.rpc('admin_send_checkin_now');
    expect(send.error?.code).toBe('42501');
    const read = await fam('lea').client.from('survey_overrides').select('family_id');
    expect(read.data).toEqual([]);
    expect((await fam('lea').client.rpc('is_app_admin')).data).toBe(false);
  });

  it('SC-003: "Send now" gives an override check-in on the next minute, the forced set first, then clears them', async () => {
    const { client, family } = fam('gabriel');
    const saved = await client.from('survey_overrides').upsert({ family_id: family, forced_sets: ['calendar.never_used'] });
    expect(saved.error).toBeNull();
    expect((await client.rpc('admin_send_checkin_now')).error).toBeNull();
    expect(await checkinTick('gabriel')).toBe('1 created');
    const made = await openInstance('gabriel');
    expect(made.source).toBe('override');
    expect((made.sets as { feature: string; scenario: string }[])[0]).toMatchObject({ feature: 'calendar', scenario: 'never_used' });
    const reminders = await admin.from('reminders').select('assignee_id').eq('survey_instance_id', made.id);
    expect(reminders.data).toEqual([{ assignee_id: fam('gabriel').member }]);
    const after = await client.from('survey_overrides').select('send_requested_at, forced_sets').single();
    expect(after.data).toEqual({ send_requested_at: null, forced_sets: [] });
    expect(tracked).toContainEqual(expect.objectContaining({ event: 'checkin_created', props: expect.objectContaining({ source: 'override' }) }));
  });

  it('FR-001, SC-001: one email per member, linking to the check-in and the unsubscribe', async () => {
    const { id } = await openInstance('gabriel');
    expect(await emailJob().run()).toBe('1 sent');
    expect(sent).toHaveLength(1);
    const mail = sent[0];
    const token = (await recipient('gabriel', id)).unsubscribe_token;
    expect(mail).toMatchObject({ to: fam('gabriel').email, subject: 'Got 1 minute? Tell us how Cocon is working for you' });
    expect(mail?.html).toContain(`href="${APP}/checkin/${id}?entry=email"`);
    expect(mail?.headers).toEqual({ 'List-Unsubscribe': `<${API}/functions/v1/checkin-unsubscribe?t=${token}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' });
    expect((await recipient('gabriel', id)).emailed_at).not.toBeNull();
    expect(tracked).toEqual([{ family: fam('gabriel').family, event: 'checkin_email_sent', props: { instance_id: id } }]);
    // Never twice.
    expect(await emailJob().run()).toBeNull();
  });

  it('in the member\'s language; Resend failing is tried 3 more times, then logged', async () => {
    const made = await admin.rpc('create_survey_instance', {
      p_family: fam('lea').family,
      p_sets: [{ feature: 'recipes', scenario: 'light', version: 1 }],
      p_snapshot: (await admin.from('survey_instances').select('snapshot').eq('family_id', fam('gabriel').family).eq('status', 'open').single()).data?.snapshot ?? {},
      p_source: 'auto',
      p_now: new Date().toISOString(),
    });
    if (made.error) throw made.error;
    const attempts: Mail[] = [];
    const failing: Mailer = {
      send: async (mail) => {
        attempts.push(mail);
        throw new Error('Resend answered 503');
      },
    };
    expect(await emailJob(failing).run()).toBe('1 failed');
    expect(attempts).toHaveLength(4);
    expect(attempts[0]?.subject).toMatch(/^Vous avez 1 minute/);
    expect(waits).toEqual([...RETRY_DELAYS_MS]);
    expect(logged).toEqual([`checkin-emails: check-in ${made.data}, member ${fam('lea').member} not sent: Resend answered 503`]);
    expect(tracked).toEqual([]);
  });

  it('SC-002: unsubscribing stops the next check-in\'s email, not its reminder or push', async () => {
    const { id } = await openInstance('gabriel');
    const token = (await recipient('gabriel', id)).unsubscribe_token;
    expect((await admin.rpc('checkin_unsubscribe', { p_token: token })).data).toBe('automatic');
    expect(await emailJob().run()).toBe('1 unsubscribed');
    expect(tracked).toEqual([{ family: fam('gabriel').family, event: 'checkin_email_unsubscribed', props: {} }]);

    expect((await fam('gabriel').client.rpc('admin_send_checkin_now')).error).toBeNull();
    expect(await checkinTick('gabriel')).toBe('1 created');
    const next = await openInstance('gabriel');
    expect(await emailJob().run()).toBeNull();
    expect(sent).toEqual([]);
    const reminder = await admin.from('reminders').select('id').eq('survey_instance_id', next.id);
    expect(reminder.data).toHaveLength(1);
    const pushes = await admin.rpc('checkin_push_candidates', { p_now: new Date().toISOString() });
    expect((pushes.data ?? []).filter((p) => p.instance_id === next.id)).toHaveLength(1);
  });
});
