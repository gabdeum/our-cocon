import { z } from 'zod';
import { CalendarDate, CreatedOutgoingCalendar, EventIcsSource, EventIcsTicket, OutgoingCalendar, OutgoingCalendarFeed, OutgoingCalendarSettings, OutgoingCalendarToken, OutgoingCalendarUpdate } from '@cocon/schemas';
import type { Db } from './client';

/**
 * Spec 097: the signed-in member's outgoing calendars. RLS returns only their own; the token is
 * made and replaced by the database (create_outgoing_calendar, reset_outgoing_calendar_link).
 */

const COLUMNS =
  'id, name, people_member_ids, include_everyone, include_others, include_sources, include_own_private, include_secret, include_notes, token, created_at, updated_at';

/** The member's calendars, oldest first. */
export async function listOutgoingCalendars(client: Pick<Db, 'from'>): Promise<OutgoingCalendar[]> {
  const { data, error } = await client.from('outgoing_calendars').select(COLUMNS).order('created_at');
  if (error) throw error;
  return OutgoingCalendar.array().parse(data);
}

/** FR-009: creates a calendar; returns its id and token (also readable later by its owner, Q4). */
export async function createOutgoingCalendar(client: Pick<Db, 'rpc'>, settings: OutgoingCalendarSettings): Promise<{ id: string; token: string }> {
  const s = OutgoingCalendarSettings.parse(settings);
  const { data, error } = await client.rpc('create_outgoing_calendar', {
    p_name: s.name,
    p_member_ids: s.people_member_ids,
    p_everyone: s.include_everyone,
    p_others: s.include_others,
    p_sources: s.include_sources,
    p_own_private: s.include_own_private,
    p_secret: s.include_secret,
    p_notes: s.include_notes,
  });
  if (error) throw error;
  return CreatedOutgoingCalendar.parse(data);
}

/** Changes one or more settings of a calendar the member owns. */
export async function updateOutgoingCalendar(client: Pick<Db, 'from'>, id: string, change: OutgoingCalendarUpdate): Promise<void> {
  const { error } = await client.from('outgoing_calendars').update(OutgoingCalendarUpdate.parse(change)).eq('id', z.uuid().parse(id));
  if (error) throw error;
}

/** FR-009: a new link; the old one stops working at once. Returns the new token. */
export async function resetOutgoingCalendarLink(client: Pick<Db, 'rpc'>, id: string): Promise<string> {
  const { data, error } = await client.rpc('reset_outgoing_calendar_link', { p_id: z.uuid().parse(id) });
  if (error) throw error;
  return OutgoingCalendarToken.parse(data);
}

export async function deleteOutgoingCalendar(client: Pick<Db, 'from'>, id: string): Promise<void> {
  const { error } = await client.from('outgoing_calendars').delete().eq('id', z.uuid().parse(id));
  if (error) throw error;
}

/**
 * FR-010, for the feed (spec 098): what a token's calendar shows, with every privacy rule already
 * applied by the database. Null for an unknown or reset token. Called signed out (build plan Q2).
 */
export async function loadOutgoingCalendarFeed(client: Pick<Db, 'rpc'>, token: string): Promise<OutgoingCalendarFeed | null> {
  if (!OutgoingCalendarToken.safeParse(token).success) return null;
  const { data, error } = await client.rpc('get_outgoing_calendar_plans', { p_token: token });
  if (error) throw error;
  return data == null ? null : OutgoingCalendarFeed.parse(data);
}

/**
 * Spec 098 FR-013: a five-minute, single-use ticket for one Plan as the member sees it, opened on
 * `date`. The app opens {feed host}/p/{ticket}.ics with it (build plan Q5).
 */
export async function createEventIcsTicket(client: Pick<Db, 'rpc'>, eventId: string, date: string, source: EventIcsSource): Promise<string> {
  const { data, error } = await client.rpc('create_event_ics_ticket', {
    p_event_id: z.uuid().parse(eventId),
    p_date: CalendarDate.parse(date),
    p_source: EventIcsSource.parse(source),
  });
  if (error) throw error;
  return OutgoingCalendarToken.parse(data);
}

/** The ticket's Plan, once; null when it's unknown, used or expired. Called signed out by the feed server. */
export async function redeemEventIcsTicket(client: Pick<Db, 'rpc'>, ticket: string): Promise<EventIcsTicket | null> {
  if (!OutgoingCalendarToken.safeParse(ticket).success) return null;
  const { data, error } = await client.rpc('redeem_event_ics_ticket', { p_ticket: ticket });
  if (error) throw error;
  return data == null ? null : EventIcsTicket.parse(data);
}
