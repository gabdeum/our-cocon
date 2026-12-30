import type { Notification, Notifier, ServiceDb } from '@cocon/notify';
import { quietEnd, reminderWordsByLanguage } from '@cocon/reminders';
import { LanguageSetting, PublicListType, PushPayload, quietHoursOf, resolveLanguage, type Tracker } from '@cocon/schemas';
import { z } from 'zod';

/**
 * Spec 118: something new in a list a member follows. Every minute the database says who has news to
 * hear (`list_news_candidates`: 30 minutes after the first new item, once a day per list); quiet hours
 * hold it here. Each send is claimed in `list_news_sends` before it goes, as reminders to do are, so
 * nobody gets it twice (FR-008). It's sent on its own, never through the summary of spec 104.
 */

const Candidate = z.object({
  id: z.uuid(),
  family_id: z.uuid(),
  time_zone: z.string(),
  member_id: z.uuid(),
  list_id: z.uuid(),
  type: PublicListType,
  list_name: z.string(),
  /** Null: one of Trakt's own lists. */
  maker: z.string().nullable(),
  day: z.string(),
  up_to: z.string(),
  count: z.int().min(1),
  names: z.array(z.string()).min(1).max(2),
  language: LanguageSetting.catch('automatic'),
  // Null: a member with no settings row, who has the defaults.
  quiet_enabled: z.boolean().nullable(),
  quiet_from: z.string().nullable(),
  quiet_to: z.string().nullable(),
});
type Candidate = z.infer<typeof Candidate>;

/** How many are read, claimed and sent at once: a popular list has many followers, and their ids go in a URL. */
const PAGE = 150;

/** `onlyFamily`: tests only, so a fake clock never touches the other families in the local database. */
export function createListNewsJob(db: ServiceDb, notifier: Pick<Notifier, 'sendMany'>, analytics: (familyId: string) => Tracker, now: () => Date = () => new Date(), onlyFamily?: string, pageSize = PAGE) {
  /** Outside their quiet hours. A time zone this server doesn't know leaves out that family, never everyone. */
  function awake(c: Candidate, at: Date): boolean {
    try {
      return !quietEnd(at, quietHoursOf(c), c.time_zone);
    } catch {
      console.warn(`list-news: no quiet hours for family ${c.family_id}, left out`);
      return false;
    }
  }

  /** Claims each of these; only the ones not claimed before come back. */
  async function claim(due: Candidate[]): Promise<Candidate[]> {
    const { data, error } = await db
      .from('list_news_sends')
      .upsert(
        due.map(({ family_id, list_id, member_id, day, up_to }) => ({ family_id, list_id, member_id, day, up_to })),
        { onConflict: 'list_id,member_id,day', ignoreDuplicates: true },
      )
      .select('list_id, member_id');
    if (error) throw error;
    const claimed = new Set(data.map((r) => `${r.list_id}|${r.member_id}`));
    return due.filter((c) => claimed.has(`${c.list_id}|${c.member_id}`));
  }

  /** Runs once a minute. Returns a line for the log, or null when nothing was sent. */
  async function run(): Promise<string | null> {
    const at = now();
    let sent = 0;
    let after: string | undefined;
    for (;;) {
      const { data, error } = await db.rpc('list_news_candidates', { p_now: at.toISOString(), p_limit: pageSize, ...(after ? { p_after: after } : {}) });
      if (error) throw error;
      const rows = data ?? [];
      const page = rows.flatMap((row) => {
        const parsed = Candidate.safeParse(row);
        return parsed.success && (!onlyFamily || parsed.data.family_id === onlyFamily) ? [parsed.data] : [];
      });
      if (page.length) {
        const due = page.filter((c) => awake(c, at));
        const claimed = due.length ? await claim(due) : [];
        const results = await notifier.sendMany(
          claimed.map((c): Notification => ({
            kind: 'list_news',
            memberIds: [c.member_id],
            text: (device) => ({
              title: c.list_name,
              body: reminderWordsByLanguage[resolveLanguage(c.language, device.prefs.lang)].listNews(c.maker ?? 'Trakt', c.type, c.names, c.count - c.names.length),
            }),
            payload: PushPayload.parse({ kind: 'list_news', route: `/lists/${c.list_id}` }),
            ref: `${c.list_id}:${c.day}`,
            interruptionLevel: 'active',
          })),
        );
        claimed.forEach((c, i) => {
          // Every phone failed twice: logged in notification_log, not counted as sent.
          if (!results[i]?.sent) return;
          analytics(c.family_id).track('list_news_sent', { type: c.type, count: c.count });
          sent++;
        });
      }
      const last = rows[rows.length - 1];
      if (!last || rows.length < pageSize) break;
      after = last.id;
    }
    return sent ? `${sent} sent` : null;
  }

  return { run };
}
