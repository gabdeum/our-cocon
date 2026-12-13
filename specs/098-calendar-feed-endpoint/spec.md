# 098 — Calendar feed endpoint (.ics)

**Status**: Ready · **Depends on**: 097 (outgoing calendars, the selection function), 034 (recurrence and slot hours), 035 (events, exceptions), 054 (links open the iPhone app), 073 (notes Markdown), 079 (server-side analytics), 091 (the MCP server on Hetzner behind Cloudflare)

A public, secret-link endpoint that Google Calendar, Outlook and Apple Calendar subscribe to, plus a single-Plan `.ics` download. Served from the existing TypeScript server on Hetzner, behind Cloudflare. No new services or queues.

## Functional requirements

- **FR-001** `GET` feed endpoint for a token, returning `text/calendar; charset=utf-8`. Choose the cleanest hostname and path for our setup (we already have `mcp.ourcocon.com`), e.g. `https://cal.ourcocon.com/{token}.ics`, and explain the choice in the plan.
- **FR-002** The token is 32 random bytes, base64url. Look up by SHA-256 hash; compare in constant time. Unknown or revoked → 404 with an empty body.
- **FR-003** Rate limit per token and per IP (Cloudflare rule or the server's middleware).
- **FR-004** Build the calendar with a library (e.g. `ical-generator`), never by string concatenation. Output must be valid RFC 5545.
- **FR-005** Calendar properties: `X-WR-CALNAME` = calendar name; `X-WR-TIMEZONE` = family time zone; `X-WR-CALDESC` = "Plans from Our Cocon — <link to the Cocon calendar>"; `REFRESH-INTERVAL;VALUE=DURATION:PT1H`; `X-PUBLISHED-TTL:PT1H`.
- **FR-006** Each Plan:
  - `UID` = `{plan_id}@ourcocon.com`; `DTSTAMP`; `LAST-MODIFIED`; a `SEQUENCE` that increases on each edit (derive from `updated_at` if there's no counter)
  - timed Plans: `DTSTART`/`DTEND` with `TZID`
  - all-day Plans: `VALUE=DATE` (exclusive end date)
  - slot-only Plans: use the hours the app already maps each slot to (early morning … evening), in the family time zone
  - repeating Plans: `RRULE` + `EXDATE`; changed occurrences as separate `VEVENT`s with `RECURRENCE-ID`
  - `SUMMARY` = title; `LOCATION` if set
- **FR-007** Link back to Cocon, always: `URL` = the Plan's page in the app (a web URL that opens the app when it's installed, if we support that; else the web app). `DESCRIPTION` starts with `Open in Cocon: <link>`.
- **FR-008** Notes: if `include_notes`, append the notes to `DESCRIPTION` after a blank line, Markdown converted to plain text (checklists → "☐ / ☑ item", lists → "• item", links → "text (url)"). If off, the description is only the Cocon link.
- **FR-009** Never output attendees, emails, member ids, internal ids (other than the UID), or `VALARM` alerts.
- **FR-010** Plans come only from `get_outgoing_calendar_plans` (097), so all privacy rules live in one place.
- **FR-011** `ETag` = hash of the generated body; answer `If-None-Match` with 304. `Cache-Control: private, max-age=300`.
- **FR-012** Never log tokens, full URLs or Plan titles (redact the path in access logs).
- **FR-013** Single-Plan download for "Add to calendar": an authenticated endpoint or client-side generation (your call; same generator, same FR-006–FR-009 rules, plus `METHOD:PUBLISH`). File name: the Plan's title, sanitised, `.ics`. The user must be allowed to see the Plan.

## Success criteria

- **SC-001** A feed subscribed in Google Calendar, Outlook.com and Apple Calendar shows the right Plans under the chosen name.
- **SC-002** A weekly repeating Plan with one moved and one cancelled occurrence shows correctly in all three.
- **SC-003** All-day and slot-only Plans land on the right day and hours across a daylight-saving change.
- **SC-004** Every exported Plan opens in Cocon from its link.
- **SC-005** The generated feed parses without errors with an iCalendar parser (in tests).
- **SC-006** A reset or deleted calendar's URL returns 404.

## Tracking (PostHog, server-side)

| Event | When | Properties |
| --- | --- | --- |
| `outgoing_feed_fetched` | 200 response (sample at most 1 per calendar per hour) | `calendar_id`, `plan_count`, `user_agent_family` (google / microsoft / apple / other) |
| `plan_ics_downloaded` | single-Plan download | `plan_id`, `source` |

## Warnings and errors

- Feed generation fails → 500 with an empty body, and log the calendar id (not the token).
- More than 2,000 Plans in the window → keep the 2,000 closest to today and log a warning.

## Needs your attention

- Hostname and path: Claude Code to decide (as you asked).
- Slot hours: taken from the app's existing mapping. If slots don't map to hours anywhere, stop and ask.

## Changelog

- 2026-12-13: first version.
- 2026-12-13: numbered 097–099 from the calendar outbound handoff (cocon-calendar-outbound-handoff-20261213); Depends on linked to existing specs.
