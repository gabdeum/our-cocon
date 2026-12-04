// Spec 095 FR-009: POST /functions/v1/app-store/verify and /notifications. See handler.ts.
import { createClient } from 'npm:@supabase/supabase-js@2.118.0';
import { claimsOf } from '../_shared/apple.ts';
import { appleStore } from './apple.ts';
import { APPLE_ROOT_CA_G3 } from './apple-root.ts';
import { handle } from './handler.ts';

const env = (name: string) => Deno.env.get(name) ?? '';
const admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false, autoRefreshToken: false } });

// Set by provision.sh (docs/operations.md › In-App Purchase); empty locally.
const store = appleStore({
  root: Uint8Array.from(atob(APPLE_ROOT_CA_G3), (c) => c.charCodeAt(0)),
  bundleId: env('APP_STORE_BUNDLE_ID') || 'com.ourcocon.app',
  appAppleId: Number(env('APP_STORE_APP_ID')) || null,
  key: env('APP_STORE_KEY_ID') && env('APP_STORE_ISSUER_ID') && env('APP_STORE_PRIVATE_KEY')
    ? { id: env('APP_STORE_KEY_ID'), issuerId: env('APP_STORE_ISSUER_ID'), privateKey: atob(env('APP_STORE_PRIVATE_KEY')) }
    : null,
});
const posthogKey = env('APP_STORE_POSTHOG_KEY');
const posthogHost = env('APP_STORE_POSTHOG_HOST') || 'https://eu.i.posthog.com';

Deno.serve((request) =>
  handle(request, {
    ...store,
    productId: 'cocon_family_monthly',
    now: () => Date.now(),
    member: async (jwt) => {
      // A member's own token: never an assistant's (`client_id`), never the service key.
      const claims = claimsOf(jwt);
      if (claims?.role !== 'authenticated' || claims.client_id) return null;
      const { data, error } = await admin.auth.getUser(jwt);
      return error || !data.user ? null : data.user.id;
    },
    record: async (row) => {
      const { data, error } = await admin.rpc('app_store_record', {
        // Null for a subscriber whose account is gone (the SQL takes null; the generated type can't say so).
        p_user: row.user as string,
        p_original_transaction_id: row.originalTransactionId,
        p_product_id: row.productId,
        p_environment: row.environment,
        p_status: row.status,
        p_expires_at: (row.expiresAt === null ? null : new Date(row.expiresAt).toISOString()) as string,
        p_signed_at: (row.signedAt === null ? null : new Date(row.signedAt).toISOString()) as string,
      });
      if (error) throw error;
      return data as { family_id: string; new: boolean; days_into_free_time: number; counts: boolean } | null;
    },
    subscriberOf: async (originalTransactionId) => {
      const { data, error } = await admin.rpc('app_store_subscriber', { p_original_transaction_id: originalTransactionId });
      if (error) throw error;
      return (data as string | null) ?? null;
    },
    track: async (userId, familyId, event, properties) => {
      if (!posthogKey) return;
      // As the notifier: people by user id, the family as a group, never content (constitution VI).
      await fetch(`${posthogHost}/capture/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          api_key: posthogKey,
          event,
          distinct_id: userId ?? familyId,
          properties: { ...properties, $groups: { family: familyId }, ...(userId ? {} : { $process_person_profile: false }) },
        }),
      });
    },
  }),
);
