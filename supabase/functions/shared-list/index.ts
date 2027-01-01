// Spec 106: GET /functions/v1/shared-list?token=<token>&guest=<id> (or &recipe=<id>, spec 114) and POST {token, op, …},
// signed out. See handler.ts.
import { createClient } from 'npm:@supabase/supabase-js@2.118.0';
import { handle, type Refusal } from './handler.ts';
import { sealPhoto } from '../_shared/photo-links.ts';
import { CHIP_IN_APPS, chipInEffective, GiftDelivery, GiftGuestWrite, giftCase, giftListSettings, shopUrl } from '../_shared/gifts.ts';
import { appendToChecklist, LIST_BODY_MAX } from '../_shared/lists.ts';
import { TitleDetails } from '../_shared/movies.ts';
import { CACHE_DAYS } from '../titles/handler.ts';
import { SHARED_SAVE_BYTES, SHARED_WRITE_BYTES, SharedListEdit, SharedTitleSearch } from '../_shared/shared-edit.ts';

// Both are set by Supabase for every function, locally and self-hosted.
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const admin = createClient(Deno.env.get('SUPABASE_URL')!, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});
// The server's PostHog project (set for every function in infra/supabase/cocon.override.yml, named
// for spec 095, which sent the first server events). Without it, nothing is sent (locally).
const posthogKey = Deno.env.get('APP_STORE_POSTHOG_KEY') ?? '';
const posthogHost = Deno.env.get('APP_STORE_POSTHOG_HOST') || 'https://eu.i.posthog.com';

// Spec 120: the film database's key, as the `titles` function reads it.
const tmdbKey = (Deno.env.get('TMDB_API_KEY') ?? '').trim();

const refusals: readonly string[] = ['not_shared', 'read_only', 'too_many', 'taken', 'gone', 'too_much', 'full'] satisfies Refusal[];

/** A server event with no person, no family (constitution VI). At most 2 s: the guest waits. */
async function capture(event: string, properties: Record<string, unknown>) {
  if (!posthogKey) return;
  await fetch(`${posthogHost}/capture/`, {
    method: 'POST',
    signal: AbortSignal.timeout(2000),
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ api_key: posthogKey, event, distinct_id: 'shared-list', properties: { ...properties, $process_person_profile: false } }),
  });
}

/** Signed links by path: only the path and token (the host is Supabase's internal one, the page puts its own in front). */
async function sign(bucket: string, paths: string[], seconds: number): Promise<Record<string, string>> {
  const { data, error } = await admin.storage.from(bucket).createSignedUrls(paths, seconds);
  if (error) throw error;
  const relative = (url: string) => {
    const u = new URL(url);
    return u.pathname + u.search;
  };
  return Object.fromEntries(data.flatMap((d) => (d.path && d.signedUrl && !d.error ? [[d.path, relative(d.signedUrl)]] : [])));
}

Deno.serve((request) =>
  handle(request, {
    rpc: async (fn, args) => {
      const { data, error } = await admin.rpc(fn, args);
      if (error) {
        if (error.code === 'P0001' && refusals.includes(error.message)) return { refused: error.message as Refusal };
        throw error;
      }
      return { data };
    },
    // A guest is no one we know: an anonymous event.
    track: (event, properties) => capture(event, properties),
    trackGift: (e) => capture(e.event, e.properties),
    // Spec 117: a guest's change.
    trackEdit: (properties) => capture('shared_list_edited', properties),
    edits: {
      edit: (raw) => {
        const r = SharedListEdit.safeParse(raw);
        return r.success ? r.data : null;
      },
      search: (raw) => SharedTitleSearch.safeParse(raw).data ?? null,
      append: appendToChecklist,
      bodyMax: LIST_BODY_MAX,
      bytes: SHARED_WRITE_BYTES,
      saveBytes: SHARED_SAVE_BYTES,
    },
    film: {
      key: tmdbKey.startsWith('env(') ? '' : tmdbKey,
      checkDetails: (value) => TitleDetails.safeParse(value).data ?? null,
      cacheGet: async (key) => {
        const since = new Date(Date.now() - CACHE_DAYS * 86_400_000).toISOString();
        const { data, error } = await admin.from('title_cache').select('body').eq('key', key).gt('fetched_at', since).maybeSingle();
        if (error) throw error;
        return data?.body ?? null;
      },
      cachePut: async (key, body) => {
        const { error } = await admin.from('title_cache').upsert({ key, body, fetched_at: new Date().toISOString() });
        if (error) throw error;
      },
      fetch: (target, init) => fetch(target, init),
    },
    // Spec 108: gift photos; spec 114: recipe photos.
    signPhotos: (paths, seconds) => sign('gift-photos', paths, seconds),
    signRecipePhotos: (paths, seconds) => sign('recipe-photos', paths, seconds),
    // Spec 115: opened by `list-sources`.
    sealPhoto: (bucket, path) => sealPhoto(bucket, path, serviceKey, Date.now()),
    gifts: {
      giftListSettings,
      chipInEffective,
      shopUrl,
      giftCase,
      delivery: (raw) => {
        const r = GiftDelivery.safeParse(raw);
        return r.success ? r.data : null;
      },
      write: (raw) => {
        const r = GiftGuestWrite.safeParse(raw);
        return r.success ? r.data : null;
      },
      kind: (app) => CHIP_IN_APPS[app].kind,
    },
  }),
);
