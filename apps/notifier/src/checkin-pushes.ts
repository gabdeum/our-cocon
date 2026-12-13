import { CheckinSnapshot, checkinWordsByLanguage, featureList } from '@cocon/feedback';
import type { Device, Notifier, ServiceDb } from '@cocon/notify';
import { quietEnd } from '@cocon/reminders';
import { LanguageSetting, PushPayload, quietHoursOf, type QuietHours, resolveLanguage } from '@cocon/schemas';
import { z } from 'zod';

/**
 * Spec 082 FR-015, FR-016: a check-in's two pushes to each member asked. When it's made ("Got 1
 * minute?", while they haven't started), and on day 3 at 18:00 home time while they haven't sent it.
 * Never in their quiet hours: held until those end. Claimed on `survey_recipients` before the send,
 * so nobody gets one twice (SC-004: two at most); in their language (spec 076), on their phones
 * with reminders on.
 */

const Candidate = z.object({
  instance_id: z.uuid(),
  family_id: z.uuid(),
  member_id: z.uuid(),
  kind: z.enum(['created', 'follow_up']),
  due_at: z.iso.datetime({ offset: true }),
  time_zone: z.string(),
  snapshot: z.unknown(),
});
type Candidate = z.infer<typeof Candidate>;

/** `onlyFamilies`: tests only, so a fake clock never touches the other families in the local database. */
export function createCheckinPushJob(db: ServiceDb, notifier: Pick<Notifier, 'send'>, now: () => Date = () => new Date(), onlyFamilies?: readonly string[]) {
  async function people(memberIds: string[]) {
    const members = await db.from('members').select('id, user_id, language').in('id', memberIds);
    if (members.error) throw members.error;
    const userIds = members.data.flatMap((m) => (m.user_id ? [m.user_id] : []));
    const settings = await db.from('member_calendar_settings').select('user_id, quiet_enabled, quiet_from, quiet_to').in('user_id', userIds);
    if (settings.error) throw settings.error;
    const byUser = new Map(settings.data.map((s) => [s.user_id, s]));
    const byId = new Map(members.data.map((m) => [m.id, m]));
    return {
      quietOf: (memberId: string): QuietHours => {
        const s = byUser.get(byId.get(memberId)?.user_id ?? '');
        // Spec 100 FR-010: "Pause at night" off holds nothing.
        return quietHoursOf(s);
      },
      languageOf: (device: Device) => resolveLanguage(LanguageSetting.catch('automatic').parse(byId.get(device.member_id)?.language), device.prefs.lang),
    };
  }

  /** Marks the push as sent for this member; false when it already was. */
  async function claim(c: Candidate, at: Date): Promise<boolean> {
    const column = c.kind === 'created' ? 'pushed_at' : 'followed_up_at';
    const { data, error } = await db
      .from('survey_recipients')
      .update(c.kind === 'created' ? { pushed_at: at.toISOString() } : { followed_up_at: at.toISOString() })
      .eq('instance_id', c.instance_id)
      .eq('member_id', c.member_id)
      .is(column, null)
      .select('member_id');
    if (error) throw error;
    return data.length > 0;
  }

  /** Runs once a minute. Returns a line for the log, or null when nothing happened. */
  async function run(): Promise<string | null> {
    const at = now();
    const { data, error } = await db.rpc('checkin_push_candidates', { p_now: at.toISOString() });
    if (error) throw error;
    const candidates = (data ?? []).flatMap((row) => {
      const parsed = Candidate.safeParse(row);
      return parsed.success && (!onlyFamilies || onlyFamilies.includes(parsed.data.family_id)) ? [parsed.data] : [];
    });
    if (candidates.length === 0) return null;
    const who = await people([...new Set(candidates.map((c) => c.member_id))]);
    let sent = 0;
    for (const c of candidates) {
      const quiet = who.quietOf(c.member_id);
      // Held while it's quiet for them, and until the end of the quiet hours it fell in.
      const due = new Date(c.due_at);
      const from = quietEnd(due, quiet, c.time_zone) ?? due;
      if (at < from || quietEnd(at, quiet, c.time_zone)) continue;
      const snapshot = CheckinSnapshot.safeParse(c.snapshot);
      if (!snapshot.success || !(await claim(c, at))) continue;
      const result = await notifier.send({
        kind: 'checkin',
        memberIds: [c.member_id],
        text: (device) => {
          const words = checkinWordsByLanguage[who.languageOf(device)];
          const body = c.kind === 'created' ? words.pushBody(featureList(snapshot.data, who.languageOf(device))) : words.followUpBody;
          return { title: words.pushTitle, body };
        },
        payload: PushPayload.parse({ kind: 'checkin', route: `/checkin/${c.instance_id}?entry=push` }),
        ref: `${c.instance_id}:${c.kind}`,
        interruptionLevel: 'active',
      });
      if (result.sent > 0) sent++;
    }
    return sent ? `${sent} sent` : null;
  }

  return { run };
}
