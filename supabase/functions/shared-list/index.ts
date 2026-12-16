// Spec 106: GET /functions/v1/shared-list?token=<token>&guest=<id> and POST {token, op: 'tick', …},
// signed out. See handler.ts.
import { createClient } from 'npm:@supabase/supabase-js@2.118.0';
import { handle, type Refusal } from './handler.ts';

// Both are set by Supabase for every function, locally and self-hosted.
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
// The server's PostHog project (set for every function in infra/supabase/cocon.override.yml, named
// for spec 095, which sent the first server events). Without it, nothing is sent (locally).
const posthogKey = Deno.env.get('APP_STORE_POSTHOG_KEY') ?? '';
const posthogHost = Deno.env.get('APP_STORE_POSTHOG_HOST') || 'https://eu.i.posthog.com';

const refusals: readonly string[] = ['not_shared', 'read_only', 'too_many'] satisfies Refusal[];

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
    track: async (event, properties) => {
      if (!posthogKey) return;
      // A guest is no one we know: an anonymous event, no person profile, no family (constitution VI).
      // At most 2 s: the guest's page waits for this answer.
      await fetch(`${posthogHost}/capture/`, {
        method: 'POST',
        signal: AbortSignal.timeout(2000),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ api_key: posthogKey, event, distinct_id: 'shared-list', properties: { ...properties, $process_person_profile: false } }),
      });
    },
  }),
);
