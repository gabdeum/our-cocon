import { buildSnapshot, CheckinSnapshot, FEEDBACK_MODULES, Feature, questionCount, selectSets, SetRef, type FeatureScore, type FeedbackModule } from '@cocon/feedback';
import type { ServiceDb } from '@cocon/notify';
import type { Json, Tracker } from '@cocon/schemas';

/**
 * Spec 081: founder households get a check-in every 14 days (FR-010). Every minute: open check-ins
 * past their 7 days expire (FR-013), then each household due one (from 09:00 home time, looked at
 * once a day) gets the sets `selectSets` picks from its usage over the last 14 days and the 14
 * before (079), frozen with their questions (FR-012). One household's error is logged and the
 * others still get theirs.
 */

type Analytics = (familyId: string) => Tracker;

function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** `onlyFamilies`: tests only, so a fake clock never touches the other families in the local database. */
export function createCheckinJob(
  db: ServiceDb,
  analytics: Analytics,
  now: () => Date = () => new Date(),
  log: (line: string) => void = console.log,
  modules: readonly FeedbackModule[] = FEEDBACK_MODULES,
  onlyFamilies?: readonly string[],
) {
  async function score(familyId: string, from: string, to: string): Promise<FeatureScore[]> {
    const { data, error } = await db.rpc('feature_usage_score', { p_family: familyId, p_from: from, p_to: to });
    if (error) throw error;
    return data;
  }

  /** One household: true when a check-in was created, false when nothing was left to ask. */
  async function forFamily(familyId: string, today: string, at: Date): Promise<boolean> {
    const [last14, prev14, seen, covered] = await Promise.all([
      score(familyId, addDays(today, -13), today),
      score(familyId, addDays(today, -27), addDays(today, -14)),
      db.rpc('feature_usage_seen', { p_family: familyId }),
      db.from('survey_coverage').select('feature, scenario, version').eq('family_id', familyId),
    ]);
    if (seen.error) throw seen.error;
    if (covered.error) throw covered.error;
    const picked = selectSets({
      modules,
      last14,
      prev14,
      seen: seen.data.map((s) => Feature.parse(s.feature)),
      covered: covered.data.flatMap((c) => SetRef.safeParse(c).data ?? []),
      today,
    });
    if (!picked.length) {
      analytics(familyId).track('checkin_skipped_nothing_left', {});
      return false;
    }
    const snapshot = CheckinSnapshot.parse(buildSnapshot(picked, modules));
    const sets = picked.map(({ feature, scenario, version }) => ({ feature, scenario, version }));
    const { error } = await db.rpc('create_survey_instance', {
      p_family: familyId,
      p_sets: sets as Json,
      p_snapshot: snapshot as unknown as Json,
      p_source: 'auto',
      p_now: at.toISOString(),
    });
    if (error) throw error;
    analytics(familyId).track('checkin_created', {
      sets: picked.map((p) => `${p.feature}.${p.scenario}`),
      question_count: questionCount(snapshot),
      source: 'auto',
    });
    return true;
  }

  async function run(): Promise<string | null> {
    const at = now();
    const expired = await db.rpc('expire_survey_instances', { p_now: at.toISOString() });
    if (expired.error) throw expired.error;
    const { data, error } = await db.rpc('checkin_due_families', { p_now: at.toISOString() });
    if (error) throw error;
    let created = 0;
    let empty = 0;
    let failed = 0;
    for (const f of data.filter((row) => !onlyFamilies || onlyFamilies.includes(row.family_id))) {
      try {
        if (await forFamily(f.family_id, f.today, at)) created++;
        else empty++;
      } catch (e) {
        failed++;
        const message = e && typeof e === 'object' && 'message' in e ? String(e.message) : String(e);
        log(`checkins: family ${f.family_id} failed: ${message}`);
      }
      // Looked at today whatever happened: nothing to ask waits for tomorrow (FR-011 step 6), and a
      // failing household isn't retried every minute.
      const marked = await db.rpc('mark_survey_checked', { p_family: f.family_id, p_day: f.today });
      if (marked.error) log(`checkins: family ${f.family_id} not marked: ${marked.error.message}`);
    }
    const parts = [
      expired.data ? `${expired.data} expired` : '',
      created ? `${created} created` : '',
      empty ? `${empty} with nothing left` : '',
      failed ? `${failed} failed` : '',
    ].filter(Boolean);
    return parts.length ? parts.join(', ') : null;
  }

  return { run };
}
