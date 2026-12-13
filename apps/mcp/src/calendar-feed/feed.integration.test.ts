// Spec 098 against local Supabase, through the real server and its anon key (build plan Q2): a
// calendar's feed parses and holds its Plans; a reset or deleted calendar's link is 404 (SC-006);
// over 2,000 Plans keeps 2,000 with a warning; a ticket downloads one Plan once, as its member sees
// it. Skipped with a notice when local Supabase isn't running (CI starts it).
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import ICAL from 'ical.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDays } from '@cocon/calendar';
import { createEventIcsTicket, createOutgoingCalendar, deleteOutgoingCalendar, resetOutgoingCalendarLink, saveEvent, type Db } from '@cocon/data';
import { defaultOutgoingCalendar } from '@cocon/schemas';
import { loadConfig } from '../config.js';
import { createHttpServer } from '../server.js';
import { adminClient, localSupabase, signInPerson } from '../../test/local.js';

const local = localSupabase();
if (!local && process.env.CI) throw new Error('Local Supabase must be running in CI for the calendar feed integration test');
if (!local) console.warn('feed.integration.test.ts skipped: local Supabase is not running (pnpm dev starts it).');

describe.skipIf(!local)('the calendar feed against local Supabase', () => {
  const { url, anonKey, serviceKey } = local ?? { url: '', anonKey: '', serviceKey: '' };
  const admin = adminClient(url, serviceKey);
  const run = randomUUID().slice(0, 8);
  const userIds: string[] = [];
  const lines: string[] = [];
  const server = createHttpServer(loadConfig({ SUPABASE_URL: url, SUPABASE_ANON_KEY: anonKey, APP_URL: 'http://localhost:8081' }), {
    log: (line) => lines.push(line),
  });
  const today = new Date().toISOString().slice(0, 10);
  let base = '';
  let gabriel: Db;
  let eva: Db;
  let gabrielMember = '';
  let evaMember = '';
  let familyId = '';

  const person = (name: string) => signInPerson(admin, url, anonKey, `feed-${name}-${run}@example.com`, userIds);
  const get = (path: string) => fetch(`${base}${path}`);
  const events = (ics: string) => new ICAL.Component(ICAL.parse(ics)).getAllSubcomponents('vevent').map((v) => new ICAL.Event(v));

  beforeAll(async () => {
    await new Promise<void>((resolve) => server.listen(0, resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    [gabriel, eva] = await Promise.all([person('gabriel'), person('eva')]);
    const fam = await gabriel.rpc('create_family', { family_name: 'Feed test', display_name: 'Gabriel' });
    if (fam.error) throw fam.error;
    const invite = await gabriel.rpc('create_invite');
    if (invite.error) throw invite.error;
    const joined = await eva.rpc('accept_invite', { token: invite.data, display_name: 'Eva' });
    if (joined.error) throw joined.error;
    const all = await gabriel.from('members').select('id, display_name, family_id');
    if (all.error) throw all.error;
    gabrielMember = all.data.find((m) => m.display_name === 'Gabriel')?.id ?? '';
    evaMember = all.data.find((m) => m.display_name === 'Eva')?.id ?? '';
    familyId = all.data[0]?.family_id ?? '';
  }, 30_000);

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    for (const id of userIds) await admin.auth.admin.deleteUser(id);
  });

  it('serves a calendar’s Plans as a valid feed, then 404 after a reset or a delete (SC-005, SC-006)', async () => {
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
    await saveEvent(gabriel, { title: 'Dentist', starts_on: addDays(today, 3), ends_on: addDays(today, 3), time_type: 'all_day', slots: [], members: [evaMember] });

    const res = await get(`/${token}.ics`);
    expect(res.status).toBe(200);
    const shown = events(await res.text());
    expect(shown.map((e) => e.summary)).toEqual(['Swimming']);
    expect(shown[0]?.uid).toBe(`${swim}@ourcocon.com`);
    expect(shown[0]?.description).toBe(`Open in Cocon: http://localhost:8081/calendar/${swim}?date=${addDays(today, 2)}\n\nBring:\n☐ Goggles`);
    expect(shown[0]?.isRecurring()).toBe(true);

    const fresh = await resetOutgoingCalendarLink(gabriel, id);
    expect((await get(`/${token}.ics`)).status).toBe(404);
    expect((await get(`/${fresh}.ics`)).status).toBe(200);
    await deleteOutgoingCalendar(gabriel, id);
    const gone = await get(`/${fresh}.ics`);
    expect(gone.status).toBe(404);
    expect(await gone.text()).toBe('');
    expect(lines.join('\n')).not.toContain(token);
  });

  it('keeps the 2,000 Plans closest to today and logs a warning', async () => {
    const rows = Array.from({ length: 2001 }, (_, i) => ({
      family_id: familyId,
      title: `Plan ${i}`,
      starts_on: addDays(today, (i % 300) + 1),
      ends_on: addDays(today, (i % 300) + 1),
      time_type: 'all_day',
      slots: [],
      visibility: 'family',
      created_by: userIds[0],
    }));
    const inserted = await admin.from('events').insert(rows).select('id');
    if (inserted.error) throw inserted.error;
    const members = await admin.from('event_members').insert(inserted.data.map((e) => ({ family_id: familyId, event_id: e.id, who: 'everyone' })));
    if (members.error) throw members.error;

    const { id, token } = await createOutgoingCalendar(gabriel, { ...defaultOutgoingCalendar(gabrielMember, 'Busy family'), people_member_ids: [] });
    lines.length = 0;
    const res = await get(`/${token}.ics`);
    expect(res.status).toBe(200);
    expect(events(await res.text())).toHaveLength(2000);
    expect(lines.map((l) => JSON.parse(l) as Record<string, unknown>)).toContainEqual(expect.objectContaining({ event: 'calendar_feed_truncated', calendar: id, plans: 2000 }));
    await deleteOutgoingCalendar(gabriel, id);
    await admin.from('events').delete().in('id', inserted.data.map((e) => e.id));
  }, 60_000);

  it('downloads one Plan once from a ticket, as its member sees it (FR-013)', async () => {
    const party = await saveEvent(eva, {
      title: 'Surprise party',
      starts_on: addDays(today, 5),
      ends_on: addDays(today, 5),
      time_type: 'slot',
      slots: ['evening'],
      members: ['everyone'],
      visibility: 'surprise',
      notes: 'Cake',
      surprise: { hidden_from: [gabrielMember], cover_title: 'Errands', cover_note: 'Back late' },
    });
    const ticket = await createEventIcsTicket(gabriel, party, addDays(today, 5), 'event_page');
    const res = await get(`/p/${ticket}.ics`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-disposition')).toContain('filename="Errands.ics"');
    const [e] = events(await res.text());
    expect(e?.summary).toBe('Errands');
    expect(e?.description).toBe(`Open in Cocon: http://localhost:8081/calendar/${party}?date=${addDays(today, 5)}\n\nBack late`);
    expect((await get(`/p/${ticket}.ics`)).status).toBe(404);
  });
});
