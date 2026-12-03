import type { McpConfig } from './config.js';

/** Each check's limit, so /health answers within 3 s even when Supabase hangs (spec 091 SC-003). */
const TIMEOUT_MS = 2000;

/**
 * One check shared by every caller for `ttlMs`: /health needs no sign-in, so a flood of requests
 * still costs Supabase at most one check every few seconds.
 */
export function sharedCheck(check: () => Promise<boolean>, ttlMs = 5000, now: () => number = Date.now): () => Promise<boolean> {
  let last: { at: number; result: Promise<boolean> } | null = null;
  return () => {
    if (!last || now() - last.at >= ttlMs) last = { at: now(), result: check().catch(() => false) };
    return last.result;
  };
}

/**
 * Spec 091 FR-001: whether Supabase answers, as the server needs it: Auth (which checks every
 * token) and PostgREST (every tool's reads and writes). PostgREST answers 503 when it can't reach
 * Postgres; any lower status (even a 401 for the anon key) means the database answered.
 */
export async function databaseReachable(
  config: Pick<McpConfig, 'supabaseUrl' | 'supabaseAnonKey'>,
  fetchImpl: typeof fetch = fetch,
): Promise<boolean> {
  const headers = { apikey: config.supabaseAnonKey, authorization: `Bearer ${config.supabaseAnonKey}` };
  const status = (path: string, method: string) =>
    fetchImpl(`${config.supabaseUrl}${path}`, { method, headers, signal: AbortSignal.timeout(TIMEOUT_MS) }).then(
      async (res) => {
        await res.body?.cancel();
        return res.status;
      },
      () => 0,
    );
  const [auth, rest] = await Promise.all([status('/auth/v1/health', 'GET'), status('/rest/v1/families?select=id&limit=0', 'HEAD')]);
  return auth >= 200 && auth < 300 && rest >= 200 && rest < 500;
}
