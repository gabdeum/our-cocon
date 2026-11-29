import type { ServiceDb } from '@cocon/notify';

/**
 * Spec 079 FR-005 and FR-006: each minute, the database rolls up yesterday's feature use for every
 * family whose day ended at 03:00 (home time zone) and deletes what's over 90 days old. Families
 * already done are skipped, so most ticks do nothing. A day is recomputed in full: running it
 * twice gives the same rows (SC-004).
 */
export function createUsageJob(db: ServiceDb, now: () => Date = () => new Date(), onlyFamily?: string) {
  return {
    async run(): Promise<string | null> {
      const { data, error } = await db.rpc('feature_usage_rollup', { p_now: now().toISOString(), ...(onlyFamily ? { p_family: onlyFamily } : {}) });
      if (error) throw error;
      return data ? `${data} ${data === 1 ? 'family' : 'families'} rolled up` : null;
    },
  };
}
