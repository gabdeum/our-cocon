// Spec 107: POST /functions/v1/gift-preview {op: 'preview' | 'photo', url}, a member's token. See handler.ts.
import { handle } from './handler.ts';

// Set by Supabase for every function, locally and self-hosted.
const url = Deno.env.get('SUPABASE_URL')!;
const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;

/**
 * A name with no records of this type gives none; any other failure (SERVFAIL, a timeout) throws,
 * after one more try, so the page is refused: an answer we couldn't check must not leave fetch's own
 * lookup free.
 */
async function lookup(hostname: string, type: 'A' | 'AAAA', again = true): Promise<string[]> {
  try {
    return await Deno.resolveDns(hostname, type);
  } catch (error) {
    if (error instanceof Deno.errors.NotFound) return [];
    if (again) return lookup(hostname, type, false);
    throw error;
  }
}

Deno.serve((request) =>
  handle(request, {
    allow: async (jwt, photo) => {
      // As the member: PostgREST checks the token, and the database counts the call.
      const response = await fetch(`${url}/rest/v1/rpc/gift_preview_call`, {
        method: 'POST',
        headers: { apikey: anonKey, Authorization: `Bearer ${jwt}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_photo: photo }),
      });
      // 401: not a valid token; 403: not a member (the function's 42501).
      if (response.status === 401 || response.status === 403) return null;
      if (!response.ok) throw new Error(`gift_preview_call ${response.status}`);
      return (await response.json()) === true;
    },
    resolve: async (hostname) => (await Promise.all([lookup(hostname, 'A'), lookup(hostname, 'AAAA')])).flat(),
    fetch: (target, init) => fetch(target, init),
  }),
);
