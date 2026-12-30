// Spec 118 against local Supabase: something new in a followed list, told once a day to whoever
// followed it (SC-001 to SC-004), after their quiet hours, in their language, never twice after a
// restart. Expo is a fake; the clock is set. What counts as new, and what's left out, is in
// supabase/tests/118_list_news.test.sql. Skipped with a notice when Supabase isn't running locally.
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import { addDays, todayIn, zonedInstant } from '@cocon/calendar';
import { createNotifier } from '@cocon/notify';
import { createTracker, type Database, type Json } from '@cocon/schemas';
import { clientOptions, localSupabase, signInPerson, type Client } from '../test/local';
import { createListNewsJob } from './list-news';

const local = localSupabase();
if (!local && process.env.CI) throw new Error('Local Supabase must be running in CI for the list news integration test');
if (!local) console.warn('list-news.integration.test.ts skipped: local Supabase is not running (pnpm dev starts it).');

const TZ = 'America/New_York';
const at = (date: string, time: string) => zonedInstant(date, time, TZ);
// From the day after tomorrow: what's new always came after the list was followed.
const day = (n: number) => addDays(todayIn(TZ), 2 + n);

describe.skipIf(!local)('list news against local Supabase', () => {
  const { url, anonKey, serviceKey } = local ?? { url: '', anonKey: '', serviceKey: '' };
  const admin = createClient<Database>(url, serviceKey, clientOptions);
  const run = randomUUID().slice(0, 8);
  const userIds: string[] = [];
  let nina: Client;
  let paul: Client;
  let family = '';
  let list = '';
  let titles = 0;
  const token = (name: string) => `ExponentPushToken[${name}${run}]`;
  type Sent = { to: string; title: string; body: string; interruptionLevel?: string; data: { kind: string; route: string } };
  let sent: Sent[] = [];
  const tracked: { event: string; props: Record<string, unknown> }[] = [];

  const fetch = (async (_: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as Sent[];
    sent.push(...body.filter((m) => m.to.endsWith(`${run}]`)));
    return new Response(JSON.stringify({ data: body.map((m) => ({ status: 'ok', id: `ticket-${m.to}` })) }));
  }) as unknown as typeof globalThis.fetch;
  const analytics = () => createTracker({ capture: (event, props) => tracked.push({ event, props }), identify: () => undefined, group: () => undefined, reset: () => undefined });
  /** A new job each time, as after a restart. */
  const tick = async (date: string, time: string, pageSize?: number) => {
    sent = [];
    tracked.length = 0;
    const now = () => at(date, time);
    await createListNewsJob(admin, createNotifier(admin, { fetch }, now), analytics, now, family, pageSize).run();
    return sent.map((m) => [m.to, m.body]);
  };
  const register = async (client: Client, name: string, prefs: Json = {}) => {
    const { error } = await client.rpc('register_push_device', { p_device_id: `${name}-${run}-device`, p_platform: 'ios', p_token: token(name), p_prefs: prefs, p_app_version: '1.0.0' });
    if (error) throw error;
  };
  /** What a sync writes for a title it brings at this moment. */
  const arrives = async (title: string, date: string, time: string) => {
    const { error } = await admin.from('list_titles').insert({ family_id: family, list_id: list, tmdb_id: 1000 + titles++, kind: 'movie', title, verified: true, new_at: at(date, time).toISOString() });
    if (error) throw error;
  };

  beforeAll(async () => {
    nina = await signInPerson(admin, url, anonKey, `news-nina-${run}@example.com`, userIds);
    const fam = await nina.rpc('create_family', { family_name: 'News test', display_name: 'Nina' });
    if (fam.error) throw fam.error;
    const invite = await nina.rpc('create_invite', {});
    if (invite.error) throw invite.error;
    paul = await signInPerson(admin, url, anonKey, `news-paul-${run}@example.com`, userIds);
    const joined = await paul.rpc('accept_invite', { token: invite.data, display_name: 'Paul' });
    if (joined.error) throw joined.error;
    const me = await admin.from('members').select('family_id').eq('user_id', userIds[0] as string).single();
    if (me.error) throw me.error;
    family = me.data.family_id;
    const tz = await nina.rpc('claim_home_time_zone', { tz: TZ });
    if (tz.error) throw tz.error;
    for (const client of [nina, paul]) {
      const quiet = await client.from('member_calendar_settings').insert({ family_id: family, quiet_from: '21:00', quiet_to: '08:00' });
      if (quiet.error) throw quiet.error;
    }
    await register(nina, 'nina');
    await register(nina, 'ninaipad', { lists_on: false });
    await register(paul, 'paul', { lang: 'fr' });
    // Nina follows a list of 40.
    const followed = await admin.rpc('save_source_list', {
      p_user: userIds[0] as string, p_mode: 'follow', p_source: 'trakt', p_ref: `118${Date.now()}`, p_language: 'en', p_name: 'Rainy days', p_maker: 'Les Martin',
      p_titles: Array.from({ length: 40 }, (_, i) => ({ tmdb_id: i + 1, kind: 'movie', title: `Old ${i}` })),
    });
    if (followed.error) throw followed.error;
    list = followed.data;
  }, 30_000);

  afterAll(async () => {
    if (family) await admin.from('families').delete().eq('id', family);
    for (const id of userIds) await admin.auth.admin.deleteUser(id);
  });

  it('SC-004: following a list of 40 sends nothing', async () => {
    expect(await tick(day(0), '09:00')).toEqual([]);
  });

  it('SC-001, SC-003: ten in 20 minutes make one notification, to Nina, on the phone that takes it', async () => {
    for (let i = 0; i < 10; i++) await arrives(`New ${i}`, day(0), `10:${String(i * 2).padStart(2, '0')}`);
    expect(await tick(day(0), '10:29')).toEqual([]);
    await tick(day(0), '10:30');
    expect(sent).toEqual([
      expect.objectContaining({ to: token('nina'), title: 'Rainy days', body: 'Les Martin added 10 titles: New 0, New 1 and 8 more', interruptionLevel: 'active', data: { kind: 'list_news', route: `/lists/${list}` } }),
    ]);
    expect(tracked).toEqual([{ event: 'list_news_sent', props: { type: 'movie', count: 10 } }]);
    expect(await tick(day(0), '10:31')).toEqual([]);
    const log = await admin.from('notification_log').select('kind, ref').eq('family_id', family);
    expect(log.data).toEqual([{ kind: 'list_news', ref: `${list}:${day(0)}` }]);
  });

  it('SC-001: five that afternoon wait for the next day, after quiet hours', async () => {
    for (let i = 0; i < 5; i++) await arrives(`Later ${i}`, day(0), `15:0${i}`);
    expect(await tick(day(0), '16:00')).toEqual([]);
    expect(await tick(day(1), '07:59')).toEqual([]);
    expect(await tick(day(1), '08:00')).toEqual([[token('nina'), 'Les Martin added 5 titles: Later 0, Later 1 and 3 more']]);
  });

  it('SC-002: added at 23:00, in quiet hours from 21:00 to 08:00: sent at 08:00', async () => {
    await arrives('Night film', day(3), '23:00');
    expect(await tick(day(3), '23:30')).toEqual([]);
    expect(await tick(day(4), '07:59')).toEqual([]);
    expect(await tick(day(4), '08:00')).toEqual([[token('nina'), 'Les Martin added Night film']]);
  });

  it('FR-001, FR-004: Paul turns it on for himself, and reads it in his phone’s language; every page is read', async () => {
    const on = await paul.rpc('set_list_news', { p_list: list, p_on: true });
    if (on.error) throw on.error;
    await arrives('For both', day(7), '12:00');
    expect((await tick(day(7), '12:30', 1)).sort()).toEqual([
      [token('nina'), 'Les Martin added For both'],
      [token('paul'), 'Les Martin\u00a0: nouveau titre, For both'],
    ]);
  });

  it('FR-005, FR-008: not to a phone that turned it off, nor for a list unfollowed meanwhile', async () => {
    await arrives('Unheard', day(8), '12:00');
    await register(nina, 'nina', { lists_on: false });
    const gone = await nina.from('lists').update({ deleted_at: new Date().toISOString() }).eq('id', list);
    if (gone.error) throw gone.error;
    expect(await tick(day(8), '13:00')).toEqual([]);
    const back = await nina.from('lists').update({ deleted_at: null }).eq('id', list);
    if (back.error) throw back.error;
    expect(await tick(day(8), '13:01')).toEqual([[token('paul'), 'Les Martin\u00a0: nouveau titre, Unheard']]);
  });
});
