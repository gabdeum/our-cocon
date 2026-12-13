import { Platform } from 'react-native';
import type { OutgoingCalendar } from '@cocon/schemas';
import { loadConfig, type AppConfig } from './config';

/**
 * Spec 099: where the calendar feed (spec 098) lives. Not the app's own address: on an iPhone every
 * app.ourcocon.com link opens Cocon (spec 054), so feeds have their own host (build plan Q3).
 * Locally the MCP server serves them beside the app.
 */
export function feedBaseUrl(config: Pick<AppConfig, 'env' | 'mcpUrl'> = loadConfig()): string {
  if (config.env === 'prod') return 'https://cal.ourcocon.com';
  if (config.env === 'staging') return 'https://cal-staging.ourcocon.com';
  return config.mcpUrl.replace(/\/+$/, '');
}

/** The calendar's secret link, as people paste it into Google or Outlook. */
export function feedUrl(token: string, base: string): string {
  return `${base}/${token}.ics`;
}

/** The same link for Apple Calendar, which subscribes on `webcal://` (FR-006). */
export function webcalUrl(token: string, base: string): string {
  return feedUrl(token, base).replace(/^https?:\/\//, 'webcal://');
}

/** One Plan's file, from a five-minute ticket (098 FR-013, build plan Q5). */
export function planFileUrl(ticket: string, base: string): string {
  return `${base}/p/${ticket}.ics`;
}

export type CalendarProvider = 'google' | 'outlook' | 'apple' | 'other';

/** Spec 099 "Needs your attention": Apple on an iPhone, else Google. */
export function defaultProvider(os: string = Platform.OS): CalendarProvider {
  return os === 'ios' ? 'apple' : 'google';
}

export const GOOGLE_ADD_BY_URL = 'https://calendar.google.com/calendar/r/settings/addbyurl';
export const OUTLOOK_ADD_CALENDAR = 'https://outlook.live.com/calendar/0/addcalendar';

/** Who a calendar takes Plans for, in the list's order: me, the others ticked, Everyone, Other. */
export function whoNames(
  calendar: Pick<OutgoingCalendar, 'people_member_ids' | 'include_everyone' | 'include_others'>,
  members: readonly { id: string; display_name: string }[],
  myMemberId: string,
  words: { me: string; everyone: string; other: string },
): string[] {
  const ticked = new Set(calendar.people_member_ids);
  return [
    ...(ticked.has(myMemberId) ? [words.me] : []),
    ...members.filter((m) => m.id !== myMemberId && ticked.has(m.id)).map((m) => m.display_name),
    ...(calendar.include_everyone ? [words.everyone] : []),
    ...(calendar.include_others ? [words.other] : []),
  ];
}
