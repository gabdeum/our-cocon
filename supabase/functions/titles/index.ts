// Spec 109 FR-002: POST /functions/v1/titles {op: 'search' | 'details', …}, a member's token. See handler.ts.
import { createClient } from 'npm:@supabase/supabase-js@2.118.0';
import { handle, CACHE_DAYS } from './handler.ts';
import { TitleDetails, TitlesRequest } from '../_shared/movies.ts';

// Set by Supabase for every function, locally and self-hosted.
const url = Deno.env.get('SUPABASE_URL')!;
const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
// The film database's key (infra/provision.sh seals it; locally supabase/config.toml reads it from
// .env.local). A value Supabase couldn't fill in counts as none.
const tmdbKey = (Deno.env.get('TMDB_API_KEY') ?? '').trim();
const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

Deno.serve((request) =>
  handle(request, {
    key: tmdbKey.startsWith('env(') ? '' : tmdbKey,
    parse: (body) => {
      const r = TitlesRequest.safeParse(body);
      return r.success ? r.data : null;
    },
    checkDetails: (value) => {
      const r = TitleDetails.safeParse(value);
      return r.success ? r.data : null;
    },
    allow: async (jwt) => {
      // As the member: PostgREST checks the token, and the database counts the call.
      const response = await fetch(`${url}/rest/v1/rpc/titles_call`, {
        method: 'POST',
        headers: { apikey: anonKey, Authorization: `Bearer ${jwt}`, 'Content-Type': 'application/json' },
        body: '{}',
      });
      // 401: not a valid token; 403: not a member (the function's 42501).
      if (response.status === 401 || response.status === 403) return null;
      if (!response.ok) throw new Error(`titles_call ${response.status}`);
      return (await response.json()) === true;
    },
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
  }),
);
