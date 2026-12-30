// Spec 104: several reminders due on one phone at once go out as one summary. The database and Expo
// are faked; spec 046's sends, logs and receipts are tested against local Supabase (apps/notifier).
import { describe, expect, it, vi } from 'vitest';
import { createNotifier, type Bundle, type Notification } from './notifier';
import type { PushMessage } from './expo';
import type { ServiceDb } from './notifier';

const FAMILY = 'f0000000-0000-4000-8000-000000000001';
const ANNA = 'a0000000-0000-4000-8000-000000000001';
const BEN = 'b0000000-0000-4000-8000-000000000001';
const phone = (id: string, member: string, prefs: Record<string, unknown> = {}) => ({ id, family_id: FAMILY, member_id: member, expo_push_token: `ExponentPushToken[${id}xxxxxxxx]`, prefs });

function fakeDb(devices: ReturnType<typeof phone>[]) {
  const logged: Record<string, unknown>[] = [];
  const from = vi.fn((table: string) => {
    const builder: Record<string, unknown> = {};
    for (const op of ['select', 'in', 'is', 'not', 'update']) builder[op] = () => builder;
    builder.insert = (rows: Record<string, unknown>[]) => {
      logged.push(...rows);
      return Promise.resolve({ error: null });
    };
    builder.then = (resolve: (v: unknown) => unknown) => resolve({ data: table === 'push_devices' ? devices : [], error: null });
    return builder;
  });
  return { db: { from } as unknown as ServiceDb, logged };
}

function fakeExpo() {
  const sent: PushMessage[] = [];
  const fake = vi.fn(async (_url: string, init?: RequestInit) => {
    const batch = JSON.parse(String(init?.body)) as PushMessage[];
    sent.push(...batch);
    return new Response(JSON.stringify({ data: batch.map((_, i) => ({ status: 'ok', id: `t${sent.length - batch.length + i}` })) }));
  });
  return { fetch: fake as unknown as typeof fetch, sent };
}

const todo = (label: string, memberIds = [ANNA]): Notification => ({
  kind: 'todo',
  memberIds,
  title: `Today: ${label}`,
  body: 'Due today',
  label,
  ref: label,
  payload: { kind: 'todo', route: '/reminders?open=00000000-0000-4000-8000-000000000001' },
  categoryId: 'todo',
});
const plan = (label: string, memberIds = [ANNA]): Notification => ({ ...todo(label, memberIds), kind: 'reminder', title: `${label} at 10:00`, payload: { kind: 'reminder', route: '/timers' }, categoryId: undefined });

const bundle: Bundle = {
  from: 4,
  kinds: ['reminder', 'todo'],
  text: (_, items) => ({ title: `${items.length} at once`, body: items.map((i) => i.label).join(', ') }),
  payload: { kind: 'summary', route: '/' },
};

describe('sendMany (spec 104)', () => {
  it('four at once on a phone arrive as one summary, each still logged against its ticket', async () => {
    const { db, logged } = fakeDb([phone('p1', ANNA)]);
    const expo = fakeExpo();
    const onSummary = vi.fn();
    const results = await createNotifier(db, { fetch: expo.fetch }).sendMany([todo('Bins'), todo('Call Mom'), plan('Swim'), todo('Water')], { ...bundle, onSummary });
    expect(expo.sent).toEqual([
      { to: 'ExponentPushToken[p1xxxxxxxx]', title: '4 at once', body: 'Bins, Call Mom, Swim, Water', data: { kind: 'summary', route: '/' }, sound: 'default', interruptionLevel: 'active' },
    ]);
    expect(logged.map((r) => [r.kind, r.ref, r.ticket_id, r.status])).toEqual([
      ['todo', 'Bins', 't0', 'sent'],
      ['todo', 'Call Mom', 't0', 'sent'],
      ['reminder', 'Swim', 't0', 'sent'],
      ['todo', 'Water', 't0', 'sent'],
    ]);
    expect(results).toEqual([1, 1, 1, 1].map((sent) => ({ sent, failed: 0 })));
    expect(onSummary).toHaveBeenCalledTimes(1);
  });

  it('three still come one by one, and other kinds are never bundled', async () => {
    const { db } = fakeDb([phone('p1', ANNA)]);
    const expo = fakeExpo();
    const checkin: Notification = { ...todo('Check-in'), kind: 'checkin' };
    await createNotifier(db, { fetch: expo.fetch }).sendMany([todo('Bins'), todo('Call Mom'), plan('Swim'), checkin], bundle);
    expect(expo.sent.map((m) => m.title)).toEqual(['Today: Bins', 'Today: Call Mom', 'Swim at 10:00', 'Today: Check-in']);
    expect(expo.sent[0]).toMatchObject({ categoryId: 'todo' });
  });

  it('counts per phone: what a phone turned off is neither sent nor counted', async () => {
    // Ben has reminders to do off: his three plans come one by one; Anna's four are one summary.
    const { db } = fakeDb([phone('p1', ANNA), phone('p2', BEN, { todo_on: false })]);
    const expo = fakeExpo();
    const both = [ANNA, BEN];
    await createNotifier(db, { fetch: expo.fetch }).sendMany([todo('Bins', both), plan('Swim', both), plan('Dentist', both), plan('Piano', both)], bundle);
    expect(expo.sent.map((m) => [m.to, m.title])).toEqual([
      ['ExponentPushToken[p1xxxxxxxx]', '4 at once'],
      ['ExponentPushToken[p2xxxxxxxx]', 'Swim at 10:00'],
      ['ExponentPushToken[p2xxxxxxxx]', 'Dentist at 10:00'],
      ['ExponentPushToken[p2xxxxxxxx]', 'Piano at 10:00'],
    ]);
  });

  it('spec 118: list news goes on its own, never in a summary, and not to a phone that turned it off', async () => {
    const { db } = fakeDb([phone('p1', ANNA), phone('p2', BEN, { lists_on: false })]);
    const expo = fakeExpo();
    const news: Notification = { ...todo('Rainy days', [ANNA, BEN]), kind: 'list_news' };
    await createNotifier(db, { fetch: expo.fetch }).sendMany([news], bundle);
    expect(expo.sent.map((m) => m.to)).toEqual(['ExponentPushToken[p1xxxxxxxx]']);
  });

  it('an event a phone only gets on "All family events" is neither named nor counted on a phone set to Mine', async () => {
    const { db } = fakeDb([phone('p1', ANNA, { reminders_scope: 'mine' }), phone('p2', BEN, { reminders_scope: 'all' })]);
    const expo = fakeExpo();
    const both = [ANNA, BEN];
    const party: Notification = { ...plan('Surprise party', both), allFamilyOnly: both };
    await createNotifier(db, { fetch: expo.fetch }).sendMany([todo('Bins', both), todo('Call Mom', both), plan('Swim', both), party], bundle);
    const anna = expo.sent.filter((m) => m.to.includes('p1'));
    expect(anna.map((m) => m.title)).toEqual(['Today: Bins', 'Today: Call Mom', 'Swim at 10:00']);
    expect(anna.some((m) => m.body.includes('Surprise party'))).toBe(false);
    expect(expo.sent.filter((m) => m.to.includes('p2')).map((m) => [m.title, m.body])).toEqual([['4 at once', 'Bins, Call Mom, Swim, Surprise party']]);
  });

  it('without a bundle, sends each as before', async () => {
    const { db } = fakeDb([phone('p1', ANNA)]);
    const expo = fakeExpo();
    const results = await createNotifier(db, { fetch: expo.fetch }).sendMany(['A', 'B', 'C', 'D', 'E'].map((l) => todo(l)));
    expect(expo.sent).toHaveLength(5);
    expect(results.every((r) => r.sent === 1)).toBe(true);
  });
});
