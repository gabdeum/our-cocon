import type { SupabaseClient } from '@supabase/supabase-js';
import { DEFAULT_NOTIFICATION_PREFS, PushDevicePrefs, type AppLanguage, type Database, type NotificationPrefs, type PushPayload } from '@cocon/schemas';
import { getReceipts, sendPushes, type ExpoOptions, type PushMessage, type PushTicket } from './expo';

/** A Supabase client with the service role key: the notifier works for every family (FR-005). */
export type ServiceDb = SupabaseClient<Database>;

/** `reminder`: an event's (spec 049); `todo`: a reminder to do (spec 059); `list_news`: a followed list's (spec 118). */
export type LogKind = 'timer_done' | 'reminder' | 'todo' | 'checkin' | 'list_news' | 'test';

/** A phone a notification goes to, for wording it the way that phone shows times (spec 049). */
export type Device = { member_id: string; prefs: NotificationPrefs & { clock_24h?: boolean; lang?: AppLanguage } };

export type Notification = {
  kind: LogKind;
  memberIds: string[];
  /**
   * Spec 049 FR-003: of `memberIds`, those reminded only because they chose "All family events":
   * only their phones set that way get it.
   */
  allFamilyOnly?: string[];
  payload: PushPayload;
  /** What it's about, for the log (an event id and date for reminders). Never user text. */
  ref?: string;
  interruptionLevel?: PushMessage['interruptionLevel'];
  /** The actions the phone shows with it (spec 059: Done, In 1 hour, Tomorrow). */
  categoryId?: string;
  /** What it's about, in a summary of several (spec 104): the event's or reminder's title. */
  label?: string;
} & ({ title: string; body: string } | { text: (device: Device) => { title: string; body: string } });

/** One item of a summary: what it is, and its title. */
export type BundledItem = { kind: LogKind; label: string; familyId: string };

/**
 * Spec 104: several notifications due on one phone at the same moment, sent as one. Only `kinds`
 * are counted and bundled; others still go one by one.
 */
export type Bundle = {
  /** From this many on one phone at once. */
  from: number;
  kinds: LogKind[];
  /** The summary's words, for that phone (its language). */
  text: (device: Device, items: BundledItem[]) => { title: string; body: string };
  payload: PushPayload;
  /** Called once per summary sent, before it goes (for analytics). */
  onSummary?: (device: Device, items: BundledItem[]) => void;
};

/** Expo's answer for a token Apple no longer accepts (app deleted, notifications reset). */
const GONE = 'DeviceNotRegistered';
const RECEIPT_DELAY_MS = 15 * 60 * 1000;

/** A phone's saved prefs, with the defaults for anything missing or unreadable. */
export function prefsOf(raw: unknown): Device['prefs'] {
  return { ...DEFAULT_NOTIFICATION_PREFS, ...PushDevicePrefs.catch({}).parse(raw) };
}

export type SendResult = { sent: number; failed: number };

export function createNotifier(db: ServiceDb, expo: ExpoOptions, now: () => Date = () => new Date()) {
  async function disable(deviceIds: string[]) {
    if (deviceIds.length === 0) return;
    const { error } = await db.from('push_devices').update({ disabled_at: now().toISOString() }).in('id', deviceIds);
    if (error) throw error;
  }

  /** Whether this phone takes this notification (its switches, spec 049 and 059). */
  function takes(n: Notification, d: Device & { member_id: string }): boolean {
    if (!n.memberIds.includes(d.member_id)) return false;
    if (n.kind === 'reminder') return d.prefs.reminders_on && (!(n.allFamilyOnly ?? []).includes(d.member_id) || d.prefs.reminders_scope === 'all');
    // Check-ins (spec 082) are reminders to the person: the same switch.
    if (n.kind === 'todo' || n.kind === 'checkin') return d.prefs.todo_on;
    if (n.kind === 'list_news') return d.prefs.lists_on;
    return true;
  }

  /**
   * Sends to every enabled phone of these members; event reminders and reminders to do (spec 059)
   * skip phones that turned them off.
   * Failed sends are tried once more (spec 049), then logged.
   */
  async function send(n: Notification): Promise<SendResult> {
    return (await sendMany([n]))[0] as SendResult;
  }

  /**
   * `send` for several at once (one tick's reminders), one result per notification, in order. With
   * `bundle`, a phone that would get `bundle.from` or more of its kinds at once gets one summary in
   * their place (spec 104); each is still logged, against the summary's ticket.
   */
  async function sendMany(ns: Notification[], bundle?: Bundle): Promise<SendResult[]> {
    const memberIds = [...new Set(ns.flatMap((n) => n.memberIds))];
    if (memberIds.length === 0) return ns.map(() => ({ sent: 0, failed: 0 }));
    const { data, error } = await db
      .from('push_devices')
      .select('id, family_id, member_id, expo_push_token, prefs')
      .in('member_id', memberIds)
      .is('disabled_at', null)
      .not('expo_push_token', 'is', null);
    if (error) throw error;
    const devices = (data ?? []).map((d) => ({ ...d, prefs: prefsOf(d.prefs) }));
    type Phone = (typeof devices)[number];

    // What each phone would get, then each phone's messages: one per notification, or one summary.
    const sends: { device: Phone; message: PushMessage; carries: number[] }[] = [];
    for (const d of devices) {
      const mine = ns.flatMap((n, i) => (takes(n, d) ? [i] : []));
      const bundled = bundle ? mine.filter((i) => bundle.kinds.includes((ns[i] as Notification).kind)) : [];
      const together = bundle !== undefined && bundled.length >= bundle.from;
      const items = bundled.map((i) => {
        const n = ns[i] as Notification;
        return { kind: n.kind, label: n.label ?? ('text' in n ? n.text(d).title : n.title), familyId: d.family_id };
      });
      if (together) {
        sends.push({
          device: d,
          message: { to: d.expo_push_token as string, ...bundle.text(d, items), data: bundle.payload, sound: 'default', interruptionLevel: 'active' },
          carries: bundled,
        });
        bundle.onSummary?.(d, items);
      }
      for (const i of mine) {
        if (together && bundled.includes(i)) continue;
        const n = ns[i] as Notification;
        sends.push({
          device: d,
          message: {
            to: d.expo_push_token as string,
            ...('text' in n ? n.text(d) : { title: n.title, body: n.body }),
            data: n.payload,
            sound: 'default',
            ...(n.interruptionLevel ? { interruptionLevel: n.interruptionLevel } : {}),
            ...(n.categoryId ? { categoryId: n.categoryId } : {}),
          },
          carries: [i],
        });
      }
    }
    if (sends.length === 0) return ns.map(() => ({ sent: 0, failed: 0 }));

    const messages = sends.map((s) => s.message);
    const tickets = await sendPushes(messages, expo);
    const retry = tickets.flatMap((t, i) => (t.ok || t.error === GONE ? [] : [i]));
    if (retry.length) {
      const again = await sendPushes(retry.map((i) => messages[i] as PushMessage), expo);
      retry.forEach((i, k) => (tickets[i] = again[k] ?? (tickets[i] as PushTicket)));
    }
    const sentAt = now().toISOString();
    const results = ns.map(() => ({ sent: 0, failed: 0 }));
    const rows = sends.flatMap((s, k) => {
      const t = tickets[k] ?? { ok: false as const, message: 'No ticket' };
      return s.carries.map((i) => {
        const result = results[i] as SendResult;
        if (t.ok) result.sent++;
        else result.failed++;
        return {
          kind: (ns[i] as Notification).kind,
          family_id: s.device.family_id,
          member_id: s.device.member_id,
          device_id: s.device.id,
          ref: (ns[i] as Notification).ref ?? null,
          sent_at: sentAt,
          status: t.ok ? 'sent' : 'error',
          ticket_id: t.ok ? t.id : null,
          error: t.ok ? null : (t.error ?? t.message),
        };
      });
    });
    const logged = await db.from('notification_log').insert(rows);
    if (logged.error) throw logged.error;
    const gone = sends.filter((_, k) => { const t = tickets[k]; return t && !t.ok && t.error === GONE; }).map((s) => s.device.id);
    await disable([...new Set(gone)]);
    return results;
  }

  /** FR-005: receipts for sends at least 15 minutes old. Turns off phones Apple no longer accepts. */
  async function checkReceipts(): Promise<{ checked: number; failed: number }> {
    const before = new Date(now().getTime() - RECEIPT_DELAY_MS).toISOString();
    const { data, error } = await db
      .from('notification_log')
      .select('id, ticket_id, device_id')
      .eq('status', 'sent')
      .is('receipt_checked_at', null)
      .not('ticket_id', 'is', null)
      .lte('sent_at', before)
      .limit(1000);
    if (error) throw error;
    const pending = data ?? [];
    if (pending.length === 0) return { checked: 0, failed: 0 };
    // A summary (spec 104) logs each reminder it carries against its one ticket.
    const receipts = await getReceipts([...new Set(pending.map((p) => p.ticket_id as string))], expo);
    const checkedAt = now().toISOString();
    const gone: string[] = [];
    let failed = 0;
    for (const p of pending) {
      const r = receipts.get(p.ticket_id as string);
      // No receipt: Expo has forgotten it (over 24 h old). Nothing more to learn.
      const change = !r ? { receipt_checked_at: checkedAt } : r.ok
        ? { status: 'delivered', receipt_checked_at: checkedAt }
        : { status: 'failed', error: r.error ?? r.message, receipt_checked_at: checkedAt };
      if (r && !r.ok) {
        failed++;
        if (r.error === GONE && p.device_id) gone.push(p.device_id);
      }
      const updated = await db.from('notification_log').update(change).eq('id', p.id);
      if (updated.error) throw updated.error;
    }
    await disable(gone);
    return { checked: pending.length, failed };
  }

  return { send, sendMany, checkReceipts };
}
export type Notifier = ReturnType<typeof createNotifier>;
