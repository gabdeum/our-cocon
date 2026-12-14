import { reminderWordsByLanguage, SUMMARY_FROM, summaryNotificationText } from '@cocon/reminders';
import type { Notification, Notifier, SendResult, ServiceDb } from '@cocon/notify';
import { LanguageSetting, PushPayload, resolveLanguage, type Tracker } from '@cocon/schemas';

/**
 * Spec 104: one tick's event reminders (049) and reminders to do (059), sent together at its end,
 * so a phone that would get several at the same moment (09:00's "Today" and "Still to do", 07:30's
 * "Morning of", the end of quiet hours) gets one summary instead. The jobs still claim each send
 * before handing it over, so a stop before the flush loses them rather than sending them twice.
 */
export function createOutbox(db: ServiceDb, notifier: Pick<Notifier, 'sendMany'>, analytics: (familyId: string) => Tracker) {
  let queue: Notification[] = [];
  return {
    /**
     * What the jobs send through. A send is queued, and counted as reaching every member it names:
     * the jobs' "sent" analytics no longer wait for Expo's answer.
     */
    notifier: {
      send: async (n: Notification): Promise<SendResult> => {
        queue.push(n);
        return { sent: n.memberIds.length, failed: 0 };
      },
    },
    /** Sends what the tick queued. A line for the log, or null when there was nothing. */
    async flush(): Promise<string | null> {
      const ns = queue;
      queue = [];
      if (ns.length === 0) return null;
      // Spec 076 FR-012: each person's language, or on Automatic their phone's.
      const members = await db.from('members').select('id, language').in('id', [...new Set(ns.flatMap((n) => n.memberIds))]);
      if (members.error) throw members.error;
      const setting = new Map(members.data.map((m) => [m.id, LanguageSetting.catch('automatic').parse(m.language)]));
      let summaries = 0;
      const results = await notifier.sendMany(ns, {
        from: SUMMARY_FROM,
        kinds: ['reminder', 'todo'],
        text: (device, items) =>
          summaryNotificationText(
            items.map((i) => ({ kind: i.kind === 'todo' ? 'todo' : 'plan', label: i.label })),
            reminderWordsByLanguage[resolveLanguage(setting.get(device.member_id) ?? 'automatic', device.prefs.lang)],
          ),
        payload: PushPayload.parse({ kind: 'summary', route: '/' }),
        onSummary: (_, items) => {
          summaries++;
          const todos = items.filter((i) => i.kind === 'todo').length;
          analytics(items[0]?.familyId ?? '').track('notification_summary_sent', { todos, plans: items.length - todos });
        },
      });
      const failed = results.filter((r) => r.sent === 0 && r.failed > 0).length;
      const parts = [summaries ? `${summaries} summarised` : null, failed ? `${failed} failed` : null].filter(Boolean);
      return parts.length ? parts.join(', ') : null;
    },
  };
}
