import { trialEmail } from '@cocon/feedback';
import type { ServiceDb } from '@cocon/notify';
import { LanguageSetting, resolveLanguage, type Tracker } from '@cocon/schemas';
import { z } from 'zod';
import type { Mailer } from './mail.js';

/**
 * Spec 095 FR-015: the owner gets one email 5 days before the family's free time ends, unless the
 * family is subscribed or on a free plan (`trial_reminder_candidates`). Claimed on
 * `families.trial_reminder_sent_at` before sending, so it goes once; a failed send is logged, and the
 * banner on Home still says it.
 */

const Candidate = z.object({
  family_id: z.uuid(),
  email: z.string().min(3),
  name: z.string(),
  language: z.string(),
  device_lang: z.string().nullable(),
  track: z.enum(['standard', 'founders']),
  free_until: z.iso.datetime({ offset: true }),
  time_zone: z.string(),
});

export interface TrialReminderJobOptions {
  db: ServiceDb;
  /** Null: no way to send email here; the job does nothing. */
  mailer: Mailer | null;
  analytics: (familyId: string) => Tracker;
  appUrl: string;
  now?: () => Date;
  log?: (line: string) => void;
  /** Tests only, so the other families in the local database are left alone. */
  onlyFamilies?: readonly string[];
}

export const planLink = (appUrl: string) => `${appUrl.replace(/\/$/, '')}/settings/plan`;

export function createTrialReminderJob(o: TrialReminderJobOptions) {
  const now = o.now ?? (() => new Date());
  const log = o.log ?? console.log;

  async function run(): Promise<string | null> {
    if (!o.mailer) return null;
    const at = now();
    const { data, error } = await o.db.rpc('trial_reminder_candidates', { p_now: at.toISOString() });
    if (error) throw error;
    let sent = 0;
    for (const row of data ?? []) {
      const parsed = Candidate.safeParse(row);
      if (!parsed.success || (o.onlyFamilies && !o.onlyFamilies.includes(parsed.data.family_id))) continue;
      const c = parsed.data;
      const claimed = await o.db.from('families').update({ trial_reminder_sent_at: at.toISOString() }).eq('id', c.family_id).is('trial_reminder_sent_at', null).select('id');
      if (claimed.error) throw claimed.error;
      if (!claimed.data.length) continue;
      const email = trialEmail({
        name: c.name,
        language: resolveLanguage(LanguageSetting.catch('automatic').parse(c.language), c.device_lang),
        founders: c.track === 'founders',
        freeUntil: new Date(c.free_until),
        timeZone: c.time_zone,
        link: planLink(o.appUrl),
      });
      try {
        await o.mailer.send({ to: c.email, ...email });
      } catch (e) {
        log(`trial-reminders: family ${c.family_id} not sent: ${e instanceof Error ? e.message : String(e)}`);
        continue;
      }
      sent++;
      o.analytics(c.family_id).track('trial_reminder_sent', { track: c.track });
    }
    return sent ? `${sent} sent` : null;
  }

  return { run };
}
