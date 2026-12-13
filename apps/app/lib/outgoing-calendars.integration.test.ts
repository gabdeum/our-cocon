// @vitest-environment node
// Spec 097 against local Supabase, through @cocon/data: a member creates, reads, changes and resets
// an outgoing calendar; a signed-out client (the feed server, build plan Q2) reads its Plans with
// the token alone, in the shape spec 098 parses; nobody else sees it (SC-002); a reset kills the
// old link (SC-004). The rules themselves are tested in supabase/tests/097_outgoing_calendars.
// Skipped with a notice when local Supabase isn't running (CI starts it).
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import { addDays } from '@cocon/calendar';
import {
  createOutgoingCalendar,
  deleteOutgoingCalendar,
  listOutgoingCalendars,
  loadOutgoingCalendarFeed,
  resetOutgoingCalendarLink,
  saveEvent,
  updateOutgoingCalendar,
} from '@cocon/data';
import { defaultOutgoingCalendar, type Database } from '@cocon/schemas';
import { clientOptions as options, localSupabase, signInPerson, type Client } from '../test/local-supabase';

const local = localSupabase();
if (!local && process.env.CI) throw new Error('Local Supabase must be running in CI for the outgoing calendars integration test');
if (!local) console.warn('outgoing-calendars.integration.test.ts skipped: local Supabase is not running (pnpm dev starts it).');

describe.skipIf(!local)('outgoing calendars against local Supabase', () => {
  const { url, anonKey, serviceKey } = local ?? { url: '', anonKey: '', serviceKey: '' };
  const admin = createClient<Database>(url, serviceKey, options);
  const signedOut = createClient<Database>(url, anonKey, options);
  const run = randomUUID().slice(0, 8);
  const userIds: string[] = [];
  const today = new Date().toISOString().slice(0, 10);
  let gabriel: Client;
  let eva: Client;
  let gabrielMember: string;
  let evaMember: string;

  const person = (name: string) => signInPerson(admin, url, anonKey, `outgoing-${name}-${run}@example.com`, userIds);

  beforeAll(async () => {
    [gabriel, eva] = await Promise.all([person('gabriel'), person('eva')]);
    const fam = await gabriel.rpc('create_family', { family_name: 'Outgoing test', display_name: 'Gabriel' });
    if (fam.error) throw fam.error;
    const invite = await gabriel.rpc('create_invite');
    if (invite.error) throw invite.error;
    const joined = await eva.rpc('accept_invite', { token: invite.data, display_name: 'Eva' });
    if (joined.error) throw joined.error;
    const all = await gabriel.from('members').select('id, display_name');
    if (all.error) throw all.error;
    gabrielMember = all.data.find((m) => m.display_name === 'Gabriel')?.id ?? '';
    evaMember = all.data.find((m) => m.display_name === 'Eva')?.id ?? '';
  }, 30_000);

  afterAll(async () => {
    for (const id of userIds) await admin.auth.admin.deleteUser(id);
  });

  it('creates a calendar with the defaults, and only its owner sees it (SC-002)', async () => {
    const { id, token } = await createOutgoingCalendar(gabriel, defaultOutgoingCalendar(gabrielMember, 'Cocon – Outgoing test'));
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const [mine] = await listOutgoingCalendars(gabriel);
    expect(mine).toMatchObject({ id, token, people_member_ids: [gabrielMember], include_everyone: true, include_secret: false });
    expect(await listOutgoingCalendars(eva)).toEqual([]);
    await deleteOutgoingCalendar(gabriel, id);
  });

  it('serves its Plans to a signed-out client in the shape the feed parses, then nothing after a reset (SC-004)', async () => {
    const { id, token } = await createOutgoingCalendar(gabriel, defaultOutgoingCalendar(gabrielMember, 'Family plans'));
    const swim = await saveEvent(eva, {
      title: 'Swimming',
      starts_on: addDays(today, 2),
      ends_on: addDays(today, 2),
      time_type: 'slot',
      slots: ['morning'],
      recurrence: { freq: 'weekly', ends: { type: 'never' } },
      members: [gabrielMember],
      notes: 'Bring:\n- [ ] Goggles',
    });
    const evaOnly = await saveEvent(gabriel, {
      title: 'Dentist',
      starts_on: addDays(today, 3),
      ends_on: addDays(today, 3),
      time_type: 'all_day',
      slots: [],
      members: [evaMember],
    });

    const feed = await loadOutgoingCalendarFeed(signedOut, token);
    expect(feed?.calendar).toMatchObject({ id, name: 'Family plans', include_notes: true, language: 'en' });
    expect(feed?.plans.map((p) => p.id)).toContain(swim);
    expect(feed?.plans.map((p) => p.id)).not.toContain(evaOnly);
    expect(feed?.plans.find((p) => p.id === swim)).toMatchObject({ title: 'Swimming', notes: 'Bring:\n- [ ] Goggles', matches: true });

    await updateOutgoingCalendar(gabriel, id, { include_notes: false, people_member_ids: [gabrielMember, evaMember] });
    const changed = await loadOutgoingCalendarFeed(signedOut, token);
    expect(changed?.plans.find((p) => p.id === swim)?.notes).toBeNull();
    expect(changed?.plans.map((p) => p.id)).toContain(evaOnly);

    const fresh = await resetOutgoingCalendarLink(gabriel, id);
    expect(fresh).not.toBe(token);
    expect(await loadOutgoingCalendarFeed(signedOut, token)).toBeNull();
    expect((await loadOutgoingCalendarFeed(signedOut, fresh))?.calendar.id).toBe(id);
    await deleteOutgoingCalendar(gabriel, id);
    expect(await loadOutgoingCalendarFeed(signedOut, fresh)).toBeNull();
  });

  it('ignores another member changing it, and refuses them resetting its link', async () => {
    const { id } = await createOutgoingCalendar(gabriel, defaultOutgoingCalendar(gabrielMember, 'Mine'));
    await updateOutgoingCalendar(eva, id, { name: 'Taken' });
    expect((await listOutgoingCalendars(gabriel)).find((c) => c.id === id)?.name).toBe('Mine');
    await expect(resetOutgoingCalendarLink(eva, id)).rejects.toMatchObject({ code: 'P0002' });
    await deleteOutgoingCalendar(gabriel, id);
  });
});
