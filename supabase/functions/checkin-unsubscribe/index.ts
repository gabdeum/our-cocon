// Spec 083 FR-003: GET or POST /functions/v1/checkin-unsubscribe?t=<token>, signed out. See handler.ts.
import { createClient } from 'npm:@supabase/supabase-js@2.118.0';
import { handle } from './handler.ts';

// Both are set by Supabase for every function, locally and self-hosted.
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

Deno.serve((request) =>
  handle(request, {
    unsubscribe: async (token) => {
      const { data, error } = await admin.rpc('checkin_unsubscribe', { p_token: token });
      if (error) throw error;
      return typeof data === 'string' ? data : null;
    },
  }),
);
