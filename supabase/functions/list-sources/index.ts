// Specs 112 and 115: POST /functions/v1/list-sources {op: 'browse' | 'search' | …}, a member's token; GET ?photo=…. See handler.ts.
import { createClient } from 'npm:@supabase/supabase-js@2.118.0';
import { CACHE_DAYS } from '../titles/handler.ts';
import { TitleDetails } from '../_shared/movies.ts';
import { ListSourcesRequest, PREVIEW_PAGE, SEASONS_TO_FOLLOW, seasonToFollow, SOURCE_TITLES_MAX, SOURCE_TITLES_MIN, SYNC_AFTER_HOURS, TRAKT_LIKES_MIN } from '../_shared/list-sources.ts';
import { handle } from './handler.ts';

// Set by Supabase for every function, locally and self-hosted.
const url = Deno.env.get('SUPABASE_URL')!;
const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
// Sealed by infra/provision.sh; locally supabase/config.toml reads them from .env.local. A value
// Supabase couldn't fill in counts as none.
const secret = (name: string) => {
  const value = (Deno.env.get(name) ?? '').trim();
  return value.startsWith('env(') ? '' : value;
};
const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
const since = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();

/** As the member: PostgREST checks the token. Null when it isn't valid, or isn't a member's (42501). */
async function asMember(jwt: string, fn: string, args: Record<string, unknown>): Promise<unknown> {
  const response = await fetch(`${url}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: anonKey, Authorization: `Bearer ${jwt}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  });
  if (response.status === 401 || response.status === 403) return null;
  if (!response.ok) throw new Error(`${fn} ${response.status}`);
  return await response.json();
}

Deno.serve((request) =>
  handle(request, {
    traktClientId: secret('TRAKT_CLIENT_ID'),
    serviceKey,
    now: () => Date.now(),
    rules: {
      titlesMin: SOURCE_TITLES_MIN,
      titlesMax: SOURCE_TITLES_MAX,
      likesMin: TRAKT_LIKES_MIN,
      page: PREVIEW_PAGE,
      syncAfterHours: SYNC_AFTER_HOURS,
      season: (month) => {
        const season = seasonToFollow(month);
        return season ? SEASONS_TO_FOLLOW[season] : null;
      },
    },
    film: {
      key: secret('TMDB_API_KEY'),
      checkDetails: (value) => {
        const r = TitleDetails.safeParse(value);
        return r.success ? r.data : null;
      },
      cacheGet: async (key) => {
        const { data, error } = await admin.from('title_cache').select('body').eq('key', key).gt('fetched_at', since(CACHE_DAYS * 24)).maybeSingle();
        if (error) throw error;
        return data?.body ?? null;
      },
      cachePut: async (key, body) => {
        const { error } = await admin.from('title_cache').upsert({ key, body, fetched_at: new Date().toISOString() });
        if (error) throw error;
      },
      fetch: (target, init) => fetch(target, init),
    },
    parse: (body) => {
      const r = ListSourcesRequest.safeParse(body);
      return r.success ? r.data : null;
    },
    allow: async (jwt, op) => (await asMember(jwt, 'list_sources_call', { p_op: op })) as { allowed: boolean; user: string } | null,
    asMember,
    asServer: async (fn, args) => {
      const { data, error } = await admin.rpc(fn, args);
      if (error) throw error;
      return data;
    },
    cacheGet: async (key, hours) => {
      const { data, error } = await admin.from('list_source_cache').select('body').eq('key', key).gt('fetched_at', since(hours)).maybeSingle();
      if (error) throw error;
      return data?.body ?? null;
    },
    cachePut: async (key, body) => {
      const { error } = await admin.from('list_source_cache').upsert({ key, body, fetched_at: new Date().toISOString() });
      if (error) throw error;
    },
    fetch: (target, init) => fetch(target, init),
    photo: async (bucket, path) => {
      const response = await fetch(`${url}/storage/v1/object/${bucket}/${path}`, { headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` } });
      if (!response.ok || !response.body) {
        await response.body?.cancel();
        return null;
      }
      return { body: response.body, type: response.headers.get('Content-Type') ?? '' };
    },
    copyPhoto: async (bucket, from, to) => {
      const { error } = await admin.storage.from(bucket).copy(from, to);
      if (!error) return true;
      const status = String((error as { statusCode?: unknown }).statusCode ?? (error as { status?: unknown }).status ?? '');
      if (status === '409' || /exists/i.test(error.message)) return true;
      if (status === '404' || /not.?found/i.test(error.message)) return false;
      throw error;
    },
  }),
);
