import { z } from 'zod';
import { ContactAppMessage, SUPPORT_URL, type AppDetails, type HelpTopic } from '@cocon/schemas';
import type { Client } from './supabase';

/** Spec 103 FR-001: Quick help's links, on the website's support page. */
export const HELP_LINKS = { connect: `${SUPPORT_URL}#connect`, faq: `${SUPPORT_URL}#faq`, data: `${SUPPORT_URL}#data` } as const;

/** FR-006: the App Store's "Write a review" page for the app's listing. */
export const reviewUrl = (appStoreUrl: string) => `${appStoreUrl}${appStoreUrl.includes('?') ? '&' : '?'}action=write-review`;

export type SendResult = 'sent' | 'limited' | 'failed';

/**
 * FR-003: sends a message through the `contact` function, with the member's own token (the client
 * adds it). The reply-to is the account's email, which the function looks up: the app never sends one.
 */
export async function sendHelpMessage(client: Pick<Client, 'functions'>, input: { topic: HelpTopic; message: string; appDetails?: AppDetails }): Promise<SendResult> {
  const parsed = ContactAppMessage.safeParse(input);
  if (!parsed.success) return 'failed';
  const body = parsed.data;
  try {
    const { error } = await client.functions.invoke('contact', { body });
    if (!error) return 'sent';
    const status = (error as { context?: { status?: unknown } }).context?.status;
    return status === 429 ? 'limited' : 'failed';
  } catch {
    return 'failed';
  }
}

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
/** FR-005: `my_checkin_status()`, null for a household that isn't a founder. */
export const CheckinStatus = z
  .object({ today: day, next_on: day.nullable(), open_instance_id: z.uuid().nullable() })
  .nullable();
export type CheckinStatus = z.infer<typeof CheckinStatus>;

export const checkinStatusKey = (familyId: string) => ['my_checkin_status', familyId] as const;

export async function loadCheckinStatus(client: Pick<Client, 'rpc'>): Promise<CheckinStatus> {
  const { data, error } = await client.rpc('my_checkin_status');
  if (error) throw error;
  return CheckinStatus.parse(data ?? null);
}

/** Whole days from `today` to `on` (both home dates, YYYY-MM-DD). */
export function daysUntil(today: string, on: string): number {
  return Math.round((Date.parse(`${on}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
}
