/**
 * Spec 018 FR-002: removes for good the recipes deleted more than 30 days ago, with their photos.
 * Spec 020: also the grocery items cleared or removed more than a day ago (kept until then for Undo).
 * Spec 035: and the events deleted more than 30 days ago, with everything about them.
 * Spec 056: and the reminders deleted more than 30 days ago, with their history.
 * Spec 105: and the lists deleted more than 30 days ago, with what's in them and their pins.
 * Spec 107: and the gifts deleted more than 30 days ago (kept until then for Undo), then the gift
 * photos no gift uses any more (a replaced photo, a deleted gift's or list's, an abandoned upload).
 * Spec 109: and the titles taken off a movie list more than 30 days ago, and film details over 7 days old.
 * Spec 049 (032-later L118): and the notification sends and reminder deliveries over 90 days old.
 * Spec 079 FR-006: and the days each feature was used, over 120 days old.
 * Spec 045 FR-009: and tries again to revoke the Sign in with Apple of deleted accounts, through the
 * apple-sign-in Edge Function (which holds the Apple key). Apple being down never fails the purge.
 * Spec 112 FR-006: and brings followed movie lists up to date, through the list-sources Edge Function
 * (which holds Trakt's key). Trakt being down never fails the purge either.
 * Runs nightly on the server (systemd timer cocon-purge@<env>, infra/bin/cocon-purge); `pnpm purge`
 * runs it once against local Supabase.
 *
 * Only standard Supabase APIs (REST and Storage) with the service key, so it works the same on
 * Supabase Cloud. Each recipe's photo folder (`<family>/<recipe>/`: its photo, step photos and any
 * left behind) is emptied before the recipe goes, so no photo is ever left without its recipe; a
 * recipe whose photos couldn't be removed is kept for the next night.
 */

/** Same bucket as apps/app/lib/recipe-photo.ts. */
const BUCKET = 'recipe-photos';
/** Same bucket as apps/app/lib/gifts.ts. */
const GIFT_BUCKET = 'gift-photos';

export interface PurgeConfig {
  url: string;
  serviceKey: string;
  fetch?: typeof fetch;
}

export interface PurgeResult {
  recipes: number;
  photos: number;
  groceries: number;
  events: number;
  reminders: number;
  lists: number;
  gifts: number;
  /** Gift photos no gift uses any more (spec 107). */
  giftPhotos: number;
  /** Titles removed from a movie list over 30 days ago (spec 109); also clears old film details. */
  titles: number;
  /** Rows of `notification_log` and `reminder_deliveries` over 90 days old. */
  notifications: number;
  /** Feature use days over 120 days old (spec 079). */
  usage: number;
  /** The contact form's send attempts over a day old (spec 090). */
  contacts: number;
  /** Cooks untouched for 72 hours, cancelled as stale (spec 051). */
  staleCooks: number;
  /** Recipes kept for the next night because their photos couldn't be removed. */
  failed: string[];
  /** Apple sign-ins revoked, and left for the next night; null when the function couldn't be reached. */
  apple: { revoked: number; left: number } | null;
  /** Followed movie lists brought up to date (spec 112); null when the function couldn't be reached. */
  follows: number | null;
}

/** Followed lists are synced 8 at a time; a night never takes more calls than this. */
const FOLLOW_CALLS = 100;

export async function purgeDeleted({ url, serviceKey, fetch: http = fetch }: PurgeConfig): Promise<PurgeResult> {
  const call = async <T>(method: string, path: string, body: unknown): Promise<T> => {
    const res = await http(`${url}${path}`, {
      method,
      headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`${method} ${path} failed: ${res.status} ${await res.text()}`);
    return (await res.json()) as T;
  };

  const due = await call<{ id: string; family_id: string }[]>('POST', '/rest/v1/rpc/recipes_due_for_purge', {});
  const cleared: string[] = [];
  const failed: string[] = [];
  let photos = 0;
  for (const recipe of due) {
    const folder = `${recipe.family_id}/${recipe.id}`;
    try {
      const listed = await call<{ name: string; id: string | null }[]>('POST', `/storage/v1/object/list/${BUCKET}`, { prefix: folder, limit: 1000, offset: 0 });
      const files = listed.filter((f) => f.id !== null).map((f) => `${folder}/${f.name}`);
      if (files.length > 0) await call('DELETE', `/storage/v1/object/${BUCKET}`, { prefixes: files });
      photos += files.length;
      cleared.push(recipe.id);
    } catch (error) {
      failed.push(recipe.id);
      console.error(`Kept recipe ${recipe.id} for the next night: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  const recipes = cleared.length > 0 ? await call<number>('POST', '/rest/v1/rpc/purge_deleted_recipes', { ids: cleared }) : 0;
  const groceries = await call<number>('POST', '/rest/v1/rpc/purge_cleared_groceries', {});
  const events = await call<number>('POST', '/rest/v1/rpc/purge_deleted_events', {});
  const reminders = await call<number>('POST', '/rest/v1/rpc/purge_deleted_reminders', {});
  const lists = await call<number>('POST', '/rest/v1/rpc/purge_deleted_lists', {});
  // After the lists and gifts, so their photos are unused by now (the next night for a list's).
  const gifts = await call<number>('POST', '/rest/v1/rpc/purge_deleted_gifts', {});
  const unused = await call<string[]>('POST', '/rest/v1/rpc/unused_gift_photos', {});
  if (unused.length > 0) await call('DELETE', `/storage/v1/object/${GIFT_BUCKET}`, { prefixes: unused });
  const giftPhotos = unused.length;
  const titles = await call<number>('POST', '/rest/v1/rpc/purge_deleted_titles', {});
  const notifications = await call<number>('POST', '/rest/v1/rpc/purge_notification_history', {});
  const usage = await call<number>('POST', '/rest/v1/rpc/purge_feature_usage', {});
  const contacts = await call<number>('POST', '/rest/v1/rpc/purge_contact_attempts', {});
  const staleCooks = await call<number>('POST', '/rest/v1/rpc/cancel_stale_cook_sessions', {});
  const apple = await call<{ revoked: number; left: number }>('POST', '/functions/v1/apple-sign-in', { retry: true }).catch((error: unknown) => {
    console.error(`Couldn't retry the Apple revokes: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  });
  let follows: number | null = 0;
  try {
    for (let i = 0, left = true; left && i < FOLLOW_CALLS; i++) {
      const synced: { cocon: number; trakt: number; left: boolean } = await call('POST', '/functions/v1/list-sources', { op: 'sync_due' });
      follows += synced.cocon + synced.trakt;
      left = synced.left;
    }
  } catch (error) {
    console.error(`Couldn't sync the followed lists: ${error instanceof Error ? error.message : String(error)}`);
    follows = null;
  }
  return { recipes, photos, groceries, events, reminders, lists, gifts, giftPhotos, titles, notifications, usage, contacts, staleCooks, failed, apple, follows };
}

/** Local development: the URL and service key from the Supabase CLI (never printed). */
async function localConfig(): Promise<PurgeConfig | null> {
  const { execFileSync } = await import('node:child_process');
  try {
    const out = execFileSync('pnpm', ['exec', 'supabase', 'status', '-o', 'json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    const status = JSON.parse(out.slice(out.indexOf('{'))) as Record<string, string | undefined>;
    return status.API_URL && status.SERVICE_ROLE_KEY ? { url: status.API_URL, serviceKey: status.SERVICE_ROLE_KEY } : null;
  } catch {
    return null;
  }
}

// CLI: SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node purge.mjs (or `pnpm purge` locally).
if (import.meta.url === `file://${process.argv[1]}`) {
  const { SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: serviceKey } = process.env;
  const config = url && serviceKey ? { url, serviceKey } : await localConfig();
  if (!config) {
    console.error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are not set, and local Supabase is not running.');
    process.exit(1);
  }
  purgeDeleted(config).then(
    ({ recipes, photos, groceries, events, reminders, lists, gifts, giftPhotos, titles, notifications, usage, contacts, staleCooks, failed, apple, follows }) => {
      if (recipes > 0 || photos > 0) console.log(`Removed ${recipes} recipe(s) deleted over 30 days ago, and ${photos} photo(s).`);
      if (groceries > 0) console.log(`Removed ${groceries} grocery item(s) cleared over a day ago.`);
      if (events > 0) console.log(`Removed ${events} event(s) deleted over 30 days ago.`);
      if (reminders > 0) console.log(`Removed ${reminders} reminder(s) deleted over 30 days ago.`);
      if (lists > 0) console.log(`Removed ${lists} list(s) deleted over 30 days ago.`);
      if (gifts > 0) console.log(`Removed ${gifts} gift(s) deleted over 30 days ago.`);
      if (giftPhotos > 0) console.log(`Removed ${giftPhotos} gift photo(s) no gift uses.`);
      if (titles > 0) console.log(`Removed ${titles} title(s) taken off a movie list over 30 days ago.`);
      if (notifications > 0) console.log(`Removed ${notifications} notification record(s) over 90 days old.`);
      if (usage > 0) console.log(`Removed ${usage} feature use day(s) over 120 days old.`);
      if (contacts > 0) console.log(`Removed ${contacts} contact form attempt(s) over a day old.`);
      if (staleCooks > 0) console.log(`Cancelled ${staleCooks} cook(s) left in progress for over 72 hours.`);
      if (apple && apple.revoked > 0) console.log(`Revoked ${apple.revoked} Sign in with Apple of deleted accounts.`);
      if (apple && apple.left > 0) console.log(`${apple.left} Sign in with Apple revoke(s) left for the next night (Apple didn't answer).`);
      if (follows) console.log(`Brought ${follows} followed movie list(s) up to date.`);
      if (failed.length > 0) process.exit(1);
    },
    (error: unknown) => {
      console.error(error instanceof Error ? error.message : error);
      process.exit(1);
    },
  );
}
