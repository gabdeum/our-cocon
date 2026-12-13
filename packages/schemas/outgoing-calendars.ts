import { z } from 'zod';
import { CalendarDate, Recurrence, SlotKey, SlotTimes, TimeType } from './calendar';

/**
 * Spec 097: a member's outgoing calendar, the Plans they send to Google, Outlook or Apple
 * Calendar through one secret link. The database (`outgoing_calendars`,
 * `get_outgoing_calendar_plans`) decides which Plans go out; these shapes only carry them.
 */

export const OUTGOING_CALENDAR_NAME_MAX = 60;

/** A calendar's secret: 32 random bytes, base64url (098 FR-002). */
export const OutgoingCalendarToken = z.string().regex(/^[A-Za-z0-9_-]{43}$/);

/** What create_outgoing_calendar returns. */
export const CreatedOutgoingCalendar = z.object({ id: z.uuid(), token: OutgoingCalendarToken });

/** Where a Plan came from, as a calendar chooses it: added in Cocon, or by any assistant (build plan Q1). */
export const OutgoingCalendarSource = z.enum(['app', 'assistant']);
export type OutgoingCalendarSource = z.infer<typeof OutgoingCalendarSource>;

/** FR-006 "Give your calendar a name (up to 60 characters)." The app shows its own copy for this code. */
export const OutgoingCalendarName = z
  .string()
  .trim()
  .min(1, { message: 'name_required' })
  .max(OUTGOING_CALENDAR_NAME_MAX, { message: 'name_too_long' });

/** What a member chooses for a calendar (FR-006). At least one person and one source. */
export const OutgoingCalendarSettings = z
  .strictObject({
    name: OutgoingCalendarName,
    people_member_ids: z.array(z.uuid()).max(50),
    include_everyone: z.boolean(),
    include_others: z.boolean(),
    include_sources: z.array(OutgoingCalendarSource).min(1).max(2),
    include_own_private: z.boolean(),
    include_secret: z.boolean(),
    include_notes: z.boolean(),
  })
  .refine((s) => s.people_member_ids.length > 0 || s.include_everyone || s.include_others, {
    message: 'people_required',
    path: ['people_member_ids'],
  });
export type OutgoingCalendarSettings = z.infer<typeof OutgoingCalendarSettings>;

/** A change to one calendar: any of its settings. */
export const OutgoingCalendarUpdate = z.strictObject({
  name: OutgoingCalendarName.optional(),
  people_member_ids: z.array(z.uuid()).max(50).optional(),
  include_everyone: z.boolean().optional(),
  include_others: z.boolean().optional(),
  include_sources: z.array(OutgoingCalendarSource).min(1).max(2).optional(),
  include_own_private: z.boolean().optional(),
  include_secret: z.boolean().optional(),
  include_notes: z.boolean().optional(),
});
export type OutgoingCalendarUpdate = z.infer<typeof OutgoingCalendarUpdate>;

/** One of the member's calendars, as the owner reads it (RLS: theirs only). */
export const OutgoingCalendar = z.object({
  id: z.uuid(),
  name: z.string(),
  people_member_ids: z.array(z.uuid()),
  include_everyone: z.boolean(),
  include_others: z.boolean(),
  include_sources: z.array(OutgoingCalendarSource),
  include_own_private: z.boolean(),
  include_secret: z.boolean(),
  include_notes: z.boolean(),
  token: OutgoingCalendarToken,
  created_at: z.string(),
  updated_at: z.string(),
});
export type OutgoingCalendar = z.infer<typeof OutgoingCalendar>;

/** FR-007 defaults: me + Everyone, both sources, my private Plans on, surprises off, notes on. */
export function defaultOutgoingCalendar(myMemberId: string, name: string): OutgoingCalendarSettings {
  return {
    name,
    people_member_ids: [myMemberId],
    include_everyone: true,
    include_others: false,
    include_sources: ['app', 'assistant'],
    include_own_private: true,
    include_secret: false,
    include_notes: true,
  };
}

// --- What `get_outgoing_calendar_plans` returns, for the feed (spec 098) --------------------------

/** One changed or cancelled date of a repeating Plan; `matches` says whether its people are ticked. */
export const OutgoingPlanException = z.object({
  occurrence_date: CalendarDate,
  cancelled: z.boolean(),
  override: z.record(z.string(), z.unknown()).nullable(),
  matches: z.boolean(),
  updated_at: z.string(),
});
export type OutgoingPlanException = z.infer<typeof OutgoingPlanException>;

/** One Plan in a feed. `matches`: the series' own people are ticked (else only some dates are, Q7). */
export const OutgoingPlan = z.object({
  id: z.uuid(),
  title: z.string(),
  location: z.string().nullable(),
  notes: z.string().nullable(),
  starts_on: CalendarDate,
  ends_on: CalendarDate,
  time_type: TimeType,
  slots: z.array(SlotKey),
  start_time: z.string().nullable(),
  end_time: z.string().nullable(),
  recurrence: Recurrence.nullable(),
  created_at: z.string(),
  updated_at: z.string(),
  matches: z.boolean(),
  exceptions: z.array(OutgoingPlanException),
});
export type OutgoingPlan = z.infer<typeof OutgoingPlan>;

export const OutgoingCalendarFeed = z.object({
  calendar: z.object({
    id: z.uuid(),
    name: z.string(),
    include_notes: z.boolean(),
    language: z.enum(['en', 'fr', 'es']),
    time_zone: z.string(),
    slot_times: SlotTimes.nullable(),
  }),
  plans: z.array(OutgoingPlan),
  truncated: z.boolean(),
  /** The owner is a review account (spec 093): the feed sends nothing to PostHog. */
  review: z.boolean(),
});
export type OutgoingCalendarFeed = z.infer<typeof OutgoingCalendarFeed>;

// --- One Plan as an .ics file (spec 098 FR-013, build plan Q5) ---------------------------------

/** Where "Add to calendar" was tapped. */
export const EventIcsSource = z.enum(['event_page']);
export type EventIcsSource = z.infer<typeof EventIcsSource>;

/** What redeem_event_ics_ticket returns: the Plan as the member saw it, and who asked. */
export const EventIcsTicket = z.object({
  date: CalendarDate,
  calendar: z.object({
    language: z.enum(['en', 'fr', 'es']),
    time_zone: z.string(),
    slot_times: SlotTimes.nullable(),
  }),
  plan: OutgoingPlan,
  user_id: z.uuid(),
  source: EventIcsSource,
  /** A review account asked (spec 093): nothing goes to PostHog. */
  review: z.boolean(),
});
export type EventIcsTicket = z.infer<typeof EventIcsTicket>;
