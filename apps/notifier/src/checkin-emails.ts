import { checkinEmail, CheckinSnapshot } from '@cocon/feedback';
import type { ServiceDb } from '@cocon/notify';
import { LanguageSetting, resolveLanguage, type Tracker } from '@cocon/schemas';
import { z } from 'zod';
import type { Mailer } from './mail.js';

/**
 * Spec 083 FR-001–FR-004: each member asked by a check-in gets one email about it, in their
 * language, while they haven't started it. Not when they stopped check-in emails, have no address,
 * or their household's override turned the email off. Claimed on `survey_recipients.emailed_at`
 * before sending, so nobody gets it twice. Resend failing is tried 3 more times, then logged: the
 * reminder and the push still reach them. Also reports each "Stop check-in emails" once.
 */

const Candidate = z.object({
  instance_id: z.uuid(),
  family_id: z.uuid(),
  member_id: z.uuid(),
  email: z.string().min(3),
  name: z.string(),
  language: z.string(),
  device_lang: z.string().nullable(),
  snapshot: z.unknown(),
  expires_at: z.iso.datetime({ offset: true }),
  time_zone: z.string(),
  unsubscribe_token: z.uuid(),
});
type Candidate = z.infer<typeof Candidate>;

/** Waits before each retry: 1, 2 then 4 seconds. */
export const RETRY_DELAYS_MS = [1000, 2000, 4000] as const;

export interface CheckinEmailJobOptions {
  db: ServiceDb;
  /** Null: no way to send email here (a server without the Resend key); the job does nothing. */
  mailer: Mailer | null;
  analytics: (familyId: string) => Tracker;
  appUrl: string;
  publicApiUrl: string;
  now?: () => Date;
  log?: (line: string) => void;
  sleep?: (ms: number) => Promise<void>;
  /** Tests only, so the other families in the local database are left alone. */
  onlyFamilies?: readonly string[];
}

export const checkinLink = (appUrl: string, instanceId: string) => `${appUrl.replace(/\/$/, '')}/checkin/${instanceId}?entry=email`;
export const unsubscribeLink = (publicApiUrl: string, token: string) => `${publicApiUrl.replace(/\/$/, '')}/functions/v1/checkin-unsubscribe?t=${token}`;

export function createCheckinEmailJob(o: CheckinEmailJobOptions) {
  const { db, mailer, analytics } = o;
  const now = o.now ?? (() => new Date());
  const log = o.log ?? console.log;
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const mine = (familyId: string) => !o.onlyFamilies || o.onlyFamilies.includes(familyId);

  /** Marks the email as sent for this member; false when it already was. */
  async function claim(c: Candidate, at: Date): Promise<boolean> {
    const { data, error } = await db
      .from('survey_recipients')
      .update({ emailed_at: at.toISOString() })
      .eq('instance_id', c.instance_id)
      .eq('member_id', c.member_id)
      .is('emailed_at', null)
      .select('member_id');
    if (error) throw error;
    return data.length > 0;
  }

  /** Null once sent; else the last error, after 3 retries. */
  async function withRetries(deliver: () => Promise<void>): Promise<string | null> {
    let last = '';
    for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
      if (attempt > 0) await sleep(RETRY_DELAYS_MS[attempt - 1] ?? 0);
      try {
        await deliver();
        return null;
      } catch (e) {
        last = e instanceof Error ? e.message : String(e);
      }
    }
    return last;
  }

  async function emails(m: Mailer): Promise<{ sent: number; failed: number }> {
    const at = now();
    const { data, error } = await db.rpc('checkin_email_candidates', { p_now: at.toISOString() });
    if (error) throw error;
    let sent = 0;
    let failed = 0;
    for (const row of data ?? []) {
      const parsed = Candidate.safeParse(row);
      if (!parsed.success || !mine(parsed.data.family_id)) continue;
      const c = parsed.data;
      const snapshot = CheckinSnapshot.safeParse(c.snapshot);
      if (!snapshot.success || !(await claim(c, at))) continue;
      const stop = unsubscribeLink(o.publicApiUrl, c.unsubscribe_token);
      const email = checkinEmail({
        name: c.name,
        language: resolveLanguage(LanguageSetting.catch('automatic').parse(c.language), c.device_lang),
        snapshot: snapshot.data,
        expiresAt: new Date(c.expires_at),
        timeZone: c.time_zone,
        link: checkinLink(o.appUrl, c.instance_id),
        unsubscribeLink: stop,
      });
      const problem = await withRetries(() =>
        m.send({ to: c.email, ...email, headers: { 'List-Unsubscribe': `<${stop}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } }),
      );
      if (problem) {
        failed++;
        log(`checkin-emails: check-in ${c.instance_id}, member ${c.member_id} not sent: ${problem}`);
        continue;
      }
      sent++;
      analytics(c.family_id).track('checkin_email_sent', { instance_id: c.instance_id });
    }
    return { sent, failed };
  }

  /** Each "Stop check-in emails" once, as a server event (the Edge Function has no PostHog key). */
  async function unsubscribes(): Promise<number> {
    const { data, error } = await db.from('survey_recipients').select('instance_id, member_id, family_id').not('unsubscribed_at', 'is', null).is('unsubscribe_tracked_at', null).limit(100);
    if (error) throw error;
    let n = 0;
    for (const r of data.filter((x) => mine(x.family_id))) {
      const marked = await db
        .from('survey_recipients')
        .update({ unsubscribe_tracked_at: now().toISOString() })
        .eq('instance_id', r.instance_id)
        .eq('member_id', r.member_id)
        .is('unsubscribe_tracked_at', null)
        .select('member_id');
      if (marked.error) throw marked.error;
      if (!marked.data.length) continue;
      analytics(r.family_id).track('checkin_email_unsubscribed', {});
      n++;
    }
    return n;
  }

  /** Runs once a minute. Returns a line for the log, or null when nothing happened. */
  async function run(): Promise<string | null> {
    const { sent, failed } = mailer ? await emails(mailer) : { sent: 0, failed: 0 };
    const stopped = await unsubscribes();
    const parts = [sent ? `${sent} sent` : '', failed ? `${failed} failed` : '', stopped ? `${stopped} unsubscribed` : ''].filter(Boolean);
    return parts.length ? parts.join(', ') : null;
  }

  return { run };
}
