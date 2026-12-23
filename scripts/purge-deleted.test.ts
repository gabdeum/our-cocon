// Spec 018 FR-002 against local Supabase: the nightly job removes a recipe deleted 31 days ago with
// its photos, and leaves one deleted 2 days ago and a live one alone. Skipped when Supabase isn't
// running locally.
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { purgeDeleted } from './purge-deleted';

function localStatus(): { url: string; serviceKey: string } | null {
  try {
    const out = execFileSync('pnpm', ['exec', 'supabase', 'status', '-o', 'json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    const s = JSON.parse(out.slice(out.indexOf('{'))) as Record<string, string | undefined>;
    return s.API_URL && s.SERVICE_ROLE_KEY ? { url: s.API_URL, serviceKey: s.SERVICE_ROLE_KEY } : null;
  } catch {
    return null;
  }
}

const local = localStatus();
if (!local && process.env.CI) throw new Error('Local Supabase must be running in CI for the purge test');
if (!local) console.warn('purge-deleted.test.ts skipped: local Supabase is not running (pnpm dev starts it).');

const databaseUrl = process.env.TEST_DATABASE_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 0xff, 0xd9]);

describe.skipIf(!local)('the nightly purge against local Supabase', () => {
  const { url, serviceKey } = local ?? { url: '', serviceKey: '' };
  const db = new pg.Client({ connectionString: databaseUrl });
  const userId = randomUUID();
  const familyId = randomUUID();
  const old = randomUUID();
  const recent = randomUUID();
  const live = randomUUID();
  const headers = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` };
  const photo = (recipe: string) => `${familyId}/${recipe}/${randomUUID()}.jpg`;
  const photos = { old: [photo(old), photo(old)], recent: photo(recent) };

  const upload = async (path: string) => {
    const res = await fetch(`${url}/storage/v1/object/recipe-photos/${path}`, { method: 'POST', headers: { ...headers, 'Content-Type': 'image/jpeg' }, body: jpeg });
    if (!res.ok) throw new Error(`upload failed: ${res.status}`);
  };
  const listed = async (recipe: string) => {
    const res = await fetch(`${url}/storage/v1/object/list/recipe-photos`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ prefix: `${familyId}/${recipe}`, limit: 100, offset: 0 }),
    });
    return ((await res.json()) as unknown[]).length;
  };

  beforeAll(async () => {
    await db.connect();
    await db.query('insert into auth.users (id, email) values ($1, $2)', [userId, `purge-${userId}@example.com`]);
    await db.query("insert into public.families (id, name, owner_id) values ($1, 'Purge test', $2)", [familyId, userId]);
    // No one signed in, so the times are kept as given.
    await db.query(
      `insert into public.recipes (id, family_id, name, deleted_at, deleted_by) values
         ($1, $4, 'Old soup', now() - interval '31 days', $5),
         ($2, $4, 'Recent stew', now() - interval '2 days', $5),
         ($3, $4, 'Live quiche', null, null)`,
      [old, recent, live, familyId, userId],
    );
    await db.query("insert into public.recipe_steps (family_id, recipe_id, position, body, photo_path) values ($1, $2, 0, 'Simmer.', $3)", [familyId, old, photos.old[1]]);
    await db.query("insert into public.grocery_items (family_id, name, recipe_id) values ($1, 'Leeks', $2)", [familyId, old]);
    // Spec 020: cleared two days ago, and an hour ago (still undoable).
    await db.query(
      `insert into public.grocery_items (family_id, name, deleted_at) values
         ($1, 'Old milk', now() - interval '2 days'), ($1, 'Fresh bread', now() - interval '1 hour')`,
      [familyId],
    );
    // Spec 035: an event deleted 31 days ago, with an exception, and one deleted yesterday.
    await db.query(
      `insert into public.events (family_id, title, starts_on, ends_on, time_type, deleted_at) values
         ($1, 'Old party', '2026-01-01', '2026-01-01', 'all_day', now() - interval '31 days'),
         ($1, 'Recent swim', '2026-01-02', '2026-01-02', 'all_day', now() - interval '1 day')`,
      [familyId],
    );
    await db.query("insert into public.event_exceptions (family_id, event_id, occurrence_date, cancelled) select family_id, id, starts_on, true from public.events where family_id = $1", [familyId]);
    // Spec 056: a reminder deleted 31 days ago, with its history, and one deleted yesterday.
    await db.query(
      `insert into public.reminders (family_id, title, due_at, has_time, rollover, deleted_at) values
         ($1, 'Old bins', now(), true, 'day', now() - interval '31 days'),
         ($1, 'Recent bins', now(), true, 'day', now() - interval '1 day')`,
      [familyId],
    );
    await db.query("insert into public.reminder_occurrences (family_id, reminder_id, due_at, status) select family_id, id, due_at - interval '7 days', 'done' from public.reminders where family_id = $1", [familyId]);
    // Spec 105: a list deleted 31 days ago, with a pin, and one deleted yesterday.
    const lists = await db.query<{ id: string }>(
      `insert into public.lists (family_id, type, name, deleted_at) values
         ($1, 'classic', 'Old jobs', now() - interval '31 days'), ($1, 'classic', 'Recent jobs', now() - interval '1 day') returning id`,
      [familyId],
    );
    // Spec 107: on a gift list, a gift deleted 31 days ago, one deleted 29 days ago (Undo still
    // offered) and one kept.
    await db.query(
      `with l as (insert into public.lists (family_id, type, name) values ($1, 'gift', 'Birthday') returning id)
       insert into public.gifts (family_id, list_id, name, deleted_at) select $1, l.id, g.name, g.at from l,
         (values ('Old gift', now() - interval '31 days'), ('Recent gift', now() - interval '29 days'), ('Live gift', null::timestamptz)) g(name, at)`,
      [familyId],
    );
    // Spec 109: on a movie list, a title taken off 31 days ago, one 29 days ago (Undo still offered)
    // and one kept.
    await db.query(
      `with l as (insert into public.lists (family_id, type, name) values ($1, 'movie', 'Movie night') returning id)
       insert into public.list_titles (family_id, list_id, tmdb_id, kind, title, deleted_at) select $1, l.id, t.id, 'movie', t.title, t.at from l,
         (values (1, 'Old title', now() - interval '31 days'), (2, 'Recent title', now() - interval '29 days'), (3, 'Live title', null::timestamptz)) t(id, title, at)`,
      [familyId],
    );
    // Spec 049 (L118): sends and reminder deliveries 91 days and 1 day old.
    const member = await db.query<{ id: string }>("insert into public.members (family_id, role, display_name, color) values ($1, 'editor', 'James', 'sky') returning id", [familyId]);
    await db.query('insert into public.list_pins (family_id, member_id, list_key, pinned_at) select $1, $2, l.id::text, now() from unnest($3::uuid[]) l(id)', [familyId, member.rows[0]?.id, lists.rows.map((l) => l.id)]);
    await db.query(
      `insert into public.notification_log (family_id, kind, ref, status, sent_at) values
         ($1, 'reminder', 'purge-old', 'delivered', now() - interval '91 days'), ($1, 'reminder', 'purge-recent', 'sent', now() - interval '1 day')`,
      [familyId],
    );
    await db.query(
      `insert into public.reminder_deliveries (family_id, event_id, occurrence_date, kind, member_id, sent_at)
         select family_id, id, d, 'day_before', $2, now() - (case when d = starts_on then interval '91 days' else interval '1 day' end)
         from public.events, lateral (values (starts_on), (starts_on + 7)) v(d) where family_id = $1 and title = 'Recent swim'`,
      [familyId, member.rows[0]?.id],
    );
    // Spec 079: days a feature was used, 121 and 119 days ago.
    await db.query(
      `insert into public.feature_usage_days (family_id, member_id, feature, day) values
         ($1, $2, 'recipes', current_date - 121), ($1, $2, 'calendar', current_date - 119)`,
      [familyId, member.rows[0]?.id],
    );
    // Spec 090: the contact form's attempts, 25 hours and 1 hour ago (hashes only this test uses).
    await db.query(
      `insert into public.contact_attempts (who, created_at) values
         (repeat('e', 63) || '0', now() - interval '25 hours'), (repeat('e', 63) || '1', now() - interval '1 hour')`,
    );
    // Spec 051: a cook left in progress 73 hours ago (the trigger stamps now(), so it's set after).
    await db.query('insert into public.cook_sessions (family_id, recipe_id, servings) values ($1, $2, 4)', [familyId, live]);
    await db.query("set session_replication_role = replica");
    await db.query("update public.cook_sessions set last_active_at = now() - interval '73 hours' where recipe_id = $1", [live]);
    await db.query("set session_replication_role = default");
    for (const path of [...photos.old, photos.recent]) await upload(path);
  }, 30_000);

  afterAll(async () => {
    await fetch(`${url}/storage/v1/object/recipe-photos`, {
      method: 'DELETE',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ prefixes: [photos.recent] }),
    });
    await db.query('delete from auth.users where id = $1', [userId]);
    await db.query("delete from public.contact_attempts where who like repeat('e', 63) || '_'");
    await db.end();
  });

  it('removes only the recipe deleted more than 30 days ago, with its photos', async () => {
    const result = await purgeDeleted({ url, serviceKey });
    expect(result.failed).toEqual([]);
    const { rows } = await db.query<{ id: string }>('select id from public.recipes where family_id = $1 order by name', [familyId]);
    expect(rows.map((r) => r.id).sort()).toEqual([recent, live].sort());
    expect(await listed(old)).toBe(0);
    expect(await listed(recent)).toBe(1);
    const steps = await db.query('select 1 from public.recipe_steps where recipe_id = $1', [old]);
    expect(steps.rowCount).toBe(0);
    // Its grocery items stay on the list.
    const items = await db.query<{ recipe_id: string | null }>("select recipe_id from public.grocery_items where family_id = $1 and name = 'Leeks'", [familyId]);
    expect(items.rows).toEqual([{ recipe_id: null }]);
  });

  it('cancels cooks left in progress for over 72 hours as stale (spec 051)', async () => {
    await purgeDeleted({ url, serviceKey });
    const { rows } = await db.query<{ status: string; cancel_reason: string }>('select status, cancel_reason from public.cook_sessions where recipe_id = $1', [live]);
    expect(rows).toEqual([{ status: 'cancelled', cancel_reason: 'stale' }]);
  });

  it('removes grocery items cleared more than a day ago (spec 020)', async () => {
    const { rows } = await db.query<{ name: string }>('select name from public.grocery_items where family_id = $1 and deleted_at is not null', [familyId]);
    expect(rows).toEqual([{ name: 'Fresh bread' }]);
  });

  it('removes events deleted more than 30 days ago, with their exceptions (spec 035)', async () => {
    const { rows } = await db.query<{ title: string }>('select title from public.events where family_id = $1', [familyId]);
    expect(rows).toEqual([{ title: 'Recent swim' }]);
    const exceptions = await db.query('select 1 from public.event_exceptions where family_id = $1', [familyId]);
    expect(exceptions.rowCount).toBe(1);
  });

  it('removes reminders deleted more than 30 days ago, with their history (spec 056)', async () => {
    const { rows } = await db.query<{ title: string }>('select title from public.reminders where family_id = $1', [familyId]);
    expect(rows).toEqual([{ title: 'Recent bins' }]);
    const history = await db.query('select 1 from public.reminder_occurrences where family_id = $1', [familyId]);
    expect(history.rowCount).toBe(1);
  });

  it('removes gifts deleted more than 30 days ago (spec 107)', async () => {
    const { rows } = await db.query<{ name: string }>('select name from public.gifts where family_id = $1 order by name', [familyId]);
    expect(rows).toEqual([{ name: 'Live gift' }, { name: 'Recent gift' }]);
  });

  it('removes titles taken off a movie list more than 30 days ago (spec 109)', async () => {
    const { rows } = await db.query<{ title: string }>('select title from public.list_titles where family_id = $1 order by title', [familyId]);
    expect(rows).toEqual([{ title: 'Live title' }, { title: 'Recent title' }]);
  });

  it('removes lists deleted more than 30 days ago, with their pins (spec 105)', async () => {
    const { rows } = await db.query<{ name: string }>('select name from public.lists where family_id = $1', [familyId]);
    expect(rows.map((r) => r.name).sort()).toEqual(['Birthday', 'Movie night', 'Recent jobs']);
    const pins = await db.query('select 1 from public.list_pins where family_id = $1', [familyId]);
    expect(pins.rowCount).toBe(1);
  });

  it('removes notification records over 90 days old (spec 049, 032-later L118)', async () => {
    const log = await db.query<{ ref: string }>('select ref from public.notification_log where family_id = $1', [familyId]);
    expect(log.rows).toEqual([{ ref: 'purge-recent' }]);
    const deliveries = await db.query('select 1 from public.reminder_deliveries where family_id = $1', [familyId]);
    expect(deliveries.rowCount).toBe(1);
  });

  it('removes feature use days over 120 days old, keeping each feature\'s first and last day (spec 079)', async () => {
    const days = await db.query<{ feature: string }>('select feature from public.feature_usage_days where family_id = $1', [familyId]);
    expect(days.rows).toEqual([{ feature: 'calendar' }]);
    const features = await db.query('select 1 from public.feature_usage_features where family_id = $1', [familyId]);
    expect(features.rowCount).toBe(2);
  });

  it('removes the contact form\'s attempts over a day old (spec 090)', async () => {
    const { rows } = await db.query<{ who: string }>("select who from public.contact_attempts where who like repeat('e', 63) || '_'");
    expect(rows).toEqual([{ who: `${'e'.repeat(63)}1` }]);
  });

  it('retries the Apple revokes; without Apple set up (locally) they stay queued (spec 045)', async () => {
    const result = await purgeDeleted({ url, serviceKey });
    expect(result.apple).toEqual({ revoked: 0, left: expect.any(Number) });
  });

  it('syncs the followed movie lists; none due, none synced (spec 112)', async () => {
    const result = await purgeDeleted({ url, serviceKey });
    expect(result.follows).toEqual(expect.any(Number));
  });

  it('refuses a caller without the service key', async () => {
    await expect(purgeDeleted({ url, serviceKey: 'not-a-key' })).rejects.toThrow();
  });
});
