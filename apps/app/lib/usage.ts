import type { Feature } from '@cocon/feedback';
import type { Client } from './supabase';

let warnedAt = -Infinity;

/**
 * Spec 079 FR-003: records that this member used a feature, for what only the app sees (writes are
 * recorded by the database). Fire-and-forget: it never throws, never makes the caller wait, and a
 * failure (offline, say) is only logged, at most once a minute (SC-003).
 */
export function trackUsage(client: Pick<Client, 'from'>, feature: Feature, action: string, now: () => number = Date.now): void {
  const failed = (e: unknown) => {
    if (now() - warnedAt < 60_000) return;
    warnedAt = now();
    console.warn('Usage not recorded', e);
  };
  try {
    void Promise.resolve(client.from('feature_usage_events').insert({ feature, action }))
      .then(({ error }) => error && failed(error))
      .catch(failed);
  } catch (e) {
    failed(e);
  }
}
