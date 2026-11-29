import type { Feature } from '@cocon/feedback';
import type { Client } from './supabase';

let warnedAt = -Infinity;

/**
 * Spec 079 FR-003: records that this member used a feature today, for what only the app sees
 * (writes are recorded by the database). The first use each day counts; the rest change nothing.
 * Fire-and-forget: it never throws, never makes the caller wait, and a failure (offline, say) is
 * only logged, at most once a minute (SC-003).
 */
export function trackUsage(client: Pick<Client, 'rpc'>, feature: Exclude<Feature, 'assistant'>, now: () => number = Date.now): void {
  const failed = (e: unknown) => {
    if (now() - warnedAt < 60_000) return;
    warnedAt = now();
    console.warn('Usage not recorded', e);
  };
  try {
    void Promise.resolve(client.rpc('track_usage', { p_feature: feature }))
      .then(({ error }) => error && failed(error))
      .catch(failed);
  } catch (e) {
    failed(e);
  }
}
