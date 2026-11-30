import { parseSetKey } from '@cocon/feedback';
import { z } from 'zod';
import type { Db } from './client';

// Spec 083: the app admin's override for their own household (FR-006–FR-011). RLS lets only an app
// admin read or write it, and only their own household's row; the functions refuse anyone else.

const SetKey = z.string().refine((k) => parseSetKey(k) !== null, 'not a question set');

export const CheckinChannels = z.object({ reminder: z.boolean(), push: z.boolean(), email: z.boolean() });
export type CheckinChannels = z.infer<typeof CheckinChannels>;

export const CheckinOverride = z.object({
  paused: z.boolean(),
  /** Null: the usual 14 days. */
  cadence_days: z.int().min(1).max(60).nullable(),
  ignore_coverage: z.boolean(),
  /** `feature.scenario`, asked first in the next check-in. */
  forced_sets: z.array(SetKey).max(12),
  channels: CheckinChannels,
});
export type CheckinOverride = z.infer<typeof CheckinOverride>;

/** No override yet: what the household gets anyway. */
export const DEFAULT_OVERRIDE: CheckinOverride = { paused: false, cadence_days: null, ignore_coverage: false, forced_sets: [], channels: { reminder: true, push: true, email: true } };
export const DEFAULT_CADENCE_DAYS = 14;

/** FR-005: whether the signed-in person is the app admin (false for everyone else). */
export async function isAppAdmin(client: Pick<Db, 'rpc'>): Promise<boolean> {
  const { data, error } = await client.rpc('is_app_admin');
  if (error) throw error;
  return data === true;
}

/** My household's override, or the defaults when there's none. */
export async function loadOverride(client: Pick<Db, 'from'>, familyId: string): Promise<CheckinOverride> {
  const { data, error } = await client.from('survey_overrides').select('paused, cadence_days, ignore_coverage, forced_sets, channels').eq('family_id', z.uuid().parse(familyId)).maybeSingle();
  if (error) throw error;
  return data ? CheckinOverride.parse(data) : DEFAULT_OVERRIDE;
}

/** Saves the whole override (made on the first change). */
export async function saveOverride(client: Pick<Db, 'from'>, familyId: string, override: CheckinOverride): Promise<void> {
  const row = CheckinOverride.parse(override);
  const { error } = await client.from('survey_overrides').upsert({ family_id: z.uuid().parse(familyId), ...row }, { onConflict: 'family_id' });
  if (error) throw error;
}

/** The household isn't in the Founders' circle, so it gets no check-ins. */
export class NotAFounderError extends Error {
  constructor() {
    super('not_a_founder');
  }
}

/** FR-009: expires our open check-in and asks for a new one (the notifier's next minute). */
export async function sendCheckinNow(client: Pick<Db, 'rpc'>): Promise<void> {
  const { error } = await client.rpc('admin_send_checkin_now');
  if (error) throw error.message === 'not_a_founder' ? new NotAFounderError() : error;
}

/** FR-011: deletes our check-ins, answers and coverage. */
export async function resetCheckins(client: Pick<Db, 'rpc'>): Promise<void> {
  const { error } = await client.rpc('admin_reset_checkins');
  if (error) throw error;
}
