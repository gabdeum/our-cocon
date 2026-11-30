// Spec 082 against local Supabase, as the app reads and writes it: each member gets their own
// check-in reminder, first on Home (FR-003, FR-004); answers are saved as they go and reopening
// resumes with them (SC-002); one member sending doesn't touch the other's reminder (SC-003); Skip
// and its Undo; another household's link opens nothing of theirs; an expired one is closed and its
// reminders are gone (SC-005). Skipped with a notice when Supabase isn't running locally.
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import { loadCheckin, loadRemindersHome, saveCheckinAnswer, skipCheckin, submitCheckin } from '@cocon/data';
import { buildSnapshot, FEEDBACK_MODULES, type Question } from '@cocon/feedback';
import type { Database, Json } from '@cocon/schemas';
import { clientOptions, localSupabase, signInPerson, type Client } from '../test/local-supabase';

const local = localSupabase();
if (!local && process.env.CI) throw new Error('Local Supabase must be running in CI for the check-ins integration test');
if (!local) console.warn('checkins.integration.test.ts skipped: local Supabase is not running (pnpm dev starts it).');

const TZ = 'Europe/Paris';

describe.skipIf(!local)('check-ins in the app against local Supabase', () => {
  const { url, anonKey, serviceKey } = local ?? { url: '', anonKey: '', serviceKey: '' };
  const admin = createClient<Database>(url, serviceKey, clientOptions);
  const run = randomUUID().slice(0, 8);
  const userIds: string[] = [];
  const families: string[] = [];
  let gabriel: Client;
  let eva: Client;
  let sam: Client;
  let id = '';
  let question: Question;

  const make = async (family: string, at = new Date()) => {
    const set = FEEDBACK_MODULES.find((m) => m.feature === 'cooking_mode')?.scenarios.heavy;
    if (!set) throw new Error('No cooking mode set');
    const picked = [{ feature: 'cooking_mode', scenario: 'heavy', version: set.version, activeDays: 6 }] as const;
    const made = await admin.rpc('create_survey_instance', {
      p_family: family,
      p_sets: picked.map(({ feature, scenario, version }) => ({ feature, scenario, version })),
      p_snapshot: buildSnapshot(picked, FEEDBACK_MODULES) as unknown as Json,
      p_source: 'auto',
      p_now: at.toISOString(),
    });
    if (made.error) throw made.error;
    return made.data;
  };

  beforeAll(async () => {
    gabriel = await signInPerson(admin, url, anonKey, `checkins-app-gabriel-${run}@example.com`, userIds);
    const family = await gabriel.rpc('create_family', { family_name: 'Check-ins', display_name: 'Gabriel' });
    if (family.error) throw family.error;
    const invite = await gabriel.rpc('create_invite', {});
    if (invite.error) throw invite.error;
    eva = await signInPerson(admin, url, anonKey, `checkins-app-eva-${run}@example.com`, userIds);
    const joined = await eva.rpc('accept_invite', { token: invite.data, display_name: 'Eva' });
    if (joined.error) throw joined.error;
    sam = await signInPerson(admin, url, anonKey, `checkins-app-sam-${run}@example.com`, userIds);
    const other = await sam.rpc('create_family', { family_name: 'Others', display_name: 'Sam' });
    if (other.error) throw other.error;
    const me = await admin.from('members').select('family_id').eq('user_id', userIds[0] as string).single();
    if (me.error) throw me.error;
    families.push(me.data.family_id);
    const samFamily = await admin.from('members').select('family_id').eq('user_id', userIds[2] as string).single();
    if (samFamily.error) throw samFamily.error;
    families.push(samFamily.data.family_id);
    const tz = await gabriel.rpc('claim_home_time_zone', { tz: TZ });
    if (tz.error) throw tz.error;
    const founder = await admin.from('families').update({ founders_joined_at: new Date(Date.now() - 20 * 86_400_000).toISOString() }).eq('id', me.data.family_id);
    if (founder.error) throw founder.error;
    id = await make(me.data.family_id);
    const opened = await loadCheckin(gabriel, id);
    if (opened.state !== 'open') throw new Error(opened.state);
    const first = opened.snapshot.sets[0]?.questions[0];
    if (!first) throw new Error('No question');
    question = first;
  }, 30_000);

  afterAll(async () => {
    for (const f of families) await admin.from('families').delete().eq('id', f);
    for (const u of userIds) await admin.auth.admin.deleteUser(u);
  });

  it('FR-003, FR-004: my own check-in reminder, first on Home', async () => {
    const home = await loadRemindersHome(gabriel, TZ);
    expect(home.rows.map((r) => [r.kind, r.survey_instance_id])).toEqual([['checkin', id]]);
  });

  it('SC-002: answers are kept, and reopening carries on with them', async () => {
    await saveCheckinAnswer(gabriel, id, question, null);
    let again = await loadCheckin(gabriel, id);
    expect(again.state === 'open' && again.answers).toEqual({ [question.id]: null });
    const set = again.state === 'open' ? again.snapshot.sets[0]?.questions[0] : undefined;
    const answer = set?.type === 'rating_5' || set?.type === 'yes_no' ? (set.type === 'rating_5' ? 4 : true) : set?.type === 'single_choice' ? (set.options[0]?.id ?? '') : 'ok';
    await saveCheckinAnswer(gabriel, id, question, answer);
    again = await loadCheckin(gabriel, id);
    expect(again.state === 'open' && again.answers).toEqual({ [question.id]: answer });
  });

  it('SC-003: I send it; Eva’s reminder stays', async () => {
    expect(await submitCheckin(gabriel, id)).toBe(true);
    expect((await loadCheckin(gabriel, id)).state).toBe('sent');
    expect((await loadRemindersHome(gabriel, TZ)).rows).toEqual([]);
    expect((await loadRemindersHome(eva, TZ)).rows.map((r) => r.kind)).toEqual(['checkin']);
  });

  it('FR-005: Skip takes Eva’s reminder away; Undo brings it back', async () => {
    await skipCheckin(eva, id);
    expect((await loadRemindersHome(eva, TZ)).rows).toEqual([]);
    expect((await loadCheckin(eva, id)).state).toBe('closed');
    await skipCheckin(eva, id, false);
    expect((await loadRemindersHome(eva, TZ)).rows.map((r) => r.kind)).toEqual(['checkin']);
  });

  it('another household’s link opens nothing of theirs', async () => {
    expect(await loadCheckin(sam, id)).toEqual({ state: 'closed' });
  });

  it('another household’s link opens their own open check-in instead', async () => {
    const theirs = await make(families[1] as string);
    expect(await loadCheckin(sam, id)).toEqual({ state: 'mine', id: theirs });
  });

  it('SC-005: once expired, it’s closed and no check-in reminder is left', async () => {
    const expire = await admin.from('survey_instances').update({ expires_at: new Date(Date.now() - 1000).toISOString(), created_at: new Date(Date.now() - 8 * 86_400_000).toISOString() }).eq('id', id);
    if (expire.error) throw expire.error;
    const gone = await admin.rpc('expire_survey_instances', { p_now: new Date().toISOString() });
    if (gone.error) throw gone.error;
    expect((await loadCheckin(eva, id)).state).toBe('closed');
    const left = await admin.from('reminders').select('id').eq('survey_instance_id', id);
    expect(left.data).toEqual([]);
  });
});
