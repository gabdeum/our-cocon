// Spec 095 FR-015 against local Supabase: the owner gets one email 5 days before the free time ends,
// in their language, linking to Settings › Plan; never twice, and not for a family that subscribed
// or has a free plan. Emails go to a fake mailer. Skipped with a notice when Supabase isn't running.
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import { createTracker, type Database } from '@cocon/schemas';
import { clientOptions, localSupabase, signInPerson } from '../test/local';
import type { Mail, Mailer } from './mail';
import { createTrialReminderJob } from './trial-reminders';

const local = localSupabase();
if (!local && process.env.CI) throw new Error('Local Supabase must be running in CI for the trial reminder integration test');
if (!local) console.warn('trial-reminders.integration.test.ts skipped: local Supabase is not running (pnpm dev starts it).');

const DAY = 86_400_000;

describe.skipIf(!local)('the free time reminder against local Supabase', () => {
  const { url, anonKey, serviceKey } = local ?? { url: '', anonKey: '', serviceKey: '' };
  const admin = createClient<Database>(url, serviceKey, clientOptions);
  const run = randomUUID().slice(0, 8);
  const userIds: string[] = [];
  const families: Record<string, string> = {};
  const tracked: { family: string; event: string; props: Record<string, unknown> }[] = [];
  const sent: Mail[] = [];
  const mailer: Mailer = { send: async (mail) => void sent.push(mail) };
  const analytics = (family: string) =>
    createTracker({ capture: (event, props) => tracked.push({ family, event, props }), identify: () => undefined, group: () => undefined, reset: () => undefined });
  const job = () => createTrialReminderJob({ db: admin, mailer, analytics, appUrl: 'https://app.example.test/', onlyFamilies: Object.values(families) });
  const family = (name: string) => families[name] ?? '';

  /** An owner and their family, `daysIn` days into the free time. */
  async function household(name: string, daysIn: number, language?: 'fr') {
    const client = await signInPerson(admin, url, anonKey, `trial-${name}-${run}@example.com`, userIds);
    const made = await client.rpc('create_family', { family_name: `Trial ${name}`, display_name: name });
    if (made.error) throw made.error;
    families[name] = String(made.data);
    const moved = await admin.from('families').update({ free_from: new Date(Date.now() - daysIn * DAY).toISOString() }).eq('id', family(name));
    if (moved.error) throw moved.error;
    if (language) {
      const set = await admin.from('members').update({ language }).eq('family_id', family(name));
      if (set.error) throw set.error;
    }
  }

  beforeAll(async () => {
    await household('gabriel', 26);
    await household('lea', 26, 'fr');
    await household('early', 20);
    await household('paid', 26);
    await household('gift', 26);
    const paid = await admin.rpc('app_store_record', {
      p_user: userIds[3] ?? '',
      p_original_transaction_id: `trial-${run}`,
      p_product_id: 'cocon_family_monthly',
      p_environment: 'production',
      p_status: 'active',
      p_expires_at: new Date(Date.now() + 30 * DAY).toISOString(),
      p_signed_at: new Date().toISOString(),
    });
    if (paid.error) throw paid.error;
    const gift = await admin.from('families').update({ complimentary_until: 'infinity' }).eq('id', family('gift'));
    if (gift.error) throw gift.error;
  }, 60_000);

  afterAll(async () => {
    for (const id of Object.values(families)) await admin.from('families').delete().eq('id', id);
    for (const id of userIds) await admin.auth.admin.deleteUser(id);
  });

  beforeEach(() => {
    tracked.length = 0;
    sent.length = 0;
  });

  it('US1: the owner hears 5 days before, once, in their language', async () => {
    expect(await job().run()).toBe('2 sent');
    const to = sent.map((m) => m.to).sort();
    expect(to).toEqual([`trial-gabriel-${run}@example.com`, `trial-lea-${run}@example.com`]);
    const english = sent.find((m) => m.to.startsWith('trial-gabriel'));
    expect(english?.subject).toMatch(/^Your Cocon's free month ends on \d{1,2} [A-Z][a-z]+$/);
    expect(english?.text).toContain('nothing is deleted');
    expect(english?.text).toContain('https://app.example.test/settings/plan');
    expect(sent.find((m) => m.to.startsWith('trial-lea'))?.subject).toMatch(/^Votre mois gratuit Our Cocon se termine le/);
    expect(tracked.map((t) => t.event)).toEqual(['trial_reminder_sent', 'trial_reminder_sent']);
    expect(tracked[0]?.props).toEqual({ track: 'standard' });

    sent.length = 0;
    expect(await job().run()).toBeNull();
    expect(sent).toEqual([]);
  });

  it('nothing for a family too early, subscribed, or on a free plan', async () => {
    const { data } = await admin.from('families').select('id, trial_reminder_sent_at').in('id', [family('early'), family('paid'), family('gift')]);
    expect(data?.every((f) => f.trial_reminder_sent_at === null)).toBe(true);
  });
});
