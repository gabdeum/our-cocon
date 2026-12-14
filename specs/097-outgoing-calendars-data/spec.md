# 097 — Outgoing calendars: data and Plan source

**Status**: Built · **Depends on**: 004 (`source` on every row, `_stamp_row`), 023 + 026 (which assistant wrote a row: `oauth_client_sources`, activity log), 033 (members, Everyone, Others), 034 (calendar engine: recurrence, slots, visibility), 035 (events data and RLS), 043 (private and surprise), 044 (MCP calendar tools)

Adds what the feed (098) and the screens (099) need: a `source` on every Plan, and a table for each member's outgoing calendars. No UI, no endpoint.

Naming: the app calls events "Plans" and reminders "To do". Code and tables keep their current names.

## Functional requirements

- **FR-001** A Plan's source is the existing `events.source` (spec 004, `public.write_source`): `app`, or the name of the assistant that created it (`claude`, `chatgpt`, `gemini`, `mcp` for an unknown client). No new column (build plan Q1).
- **FR-002** No `source_assistant` column: `source` already holds the assistant's name (Q1).
- **FR-003** Already true: `_stamp_row` sets `source` on insert from the token's OAuth client (`oauth_client_sources`, spec 023). No MCP change.
- **FR-004** Already true: the app's own sessions write `app`, and an edit never changes `source`.
- **FR-005** No backfill needed: every Plan has had `source` since spec 035.
- **FR-006** New table `outgoing_calendars`:
  - `id` uuid pk, `family_id`, `owner_member_id`
  - `name` text (1–60 chars, trimmed)
  - who's included, the shape of `event_members`: `people_member_ids` uuid[], `include_everyone` (default true), `include_others` (default false)
  - `include_sources`: `app` and/or `assistant` (any source but `app`), default both. `integration` gets added with import (032-later L224)
  - `include_own_private` bool default true
  - `include_secret` bool default false
  - `include_notes` bool default true
  - `token` text unique (Q4: kept as is, readable by its owner only, so "Copy link" always works; made and replaced by the database only)
  - `created_at`, `updated_at` (no `revoked_at`: a reset replaces the token and a delete removes the row)
- **FR-007** Default people for a new calendar: the owner + Everyone.
- **FR-008** RLS: only the owner can read, change or delete their outgoing calendars; not the family, assistants or anyone signed out. Calendars are only created through `create_outgoing_calendar`, and nobody sets the token or the owner by hand (column grants). People must be members of the family.
- **FR-009** RPC `create_outgoing_calendar(...)` returns the new calendar's id and token. RPC `reset_outgoing_calendar_link(id)` sets a new token and returns it. The old token stops working immediately.
- **FR-010** Function `get_outgoing_calendar_plans(token)` returns the Plans for a calendar, applying all rules in FR-011, and never member ids, emails or who made a Plan. Anon may call it: the feed server (098) reads with the anon key and the token is the only credential (Q2). It also returns the calendar's name, the owner's language (`en` when automatic, Q9), the family's time zone and slot times, and whether more than 2,000 Plans were cut.
- **FR-011** Selection rules:
  - by who the Plan is **for** (its people), not who created it
  - only Plans whose source is in `include_sources`
  - window: 3 months back to 12 months ahead (repeating Plans whose rule overlaps the window)
  - a tick matches the Plan's own people: "Everyone" matches Plans for Everyone, "Other" Plans for Others (Q8)
  - a repeating Plan's date whose people were changed is matched on its own (Q7)
  - the owner's own private Plans only if `include_own_private`
  - other members' private/"Busy" Plans: never
  - Plans kept secret from the owner: never
  - other secret Plans: only if `include_secret`
  - deleted Plans and To dos: never
- **FR-012** Removing a member from the family deletes their outgoing calendars, and unticks them in the others'.
- **FR-013** A read-only family (spec 095) can't create, change, reset or delete calendars; its feeds keep working (Q10).

## Success criteria

- **SC-001** Every Plan has a `source`; assistant-made Plans show the assistant's name.
- **SC-002** A member can't read or change another member's outgoing calendars (RLS test).
- **SC-003** `get_outgoing_calendar_plans` passes a test for each rule in FR-011.
- **SC-004** After a reset, the old token returns nothing.

## Tracking (PostHog)

| Event | When | Properties |
| --- | --- | --- |
| — | — | None. `event_created` already has `source` (`app` / `assistant`) (Q1). |

## Warnings and errors

- A name that's empty or over 60 chars → "Give your calendar a name (up to 60 characters)." (the database refuses it; the app shows this copy in 099)
- Token collisions: retry generation; never surface to the user.

## Needs your attention

- Defaults chosen: people = me + Everyone, sources = both, private on, secret off, notes on.
- Plans already store a "created via" field (`events.source`, with the assistant's name), so it's reused and `source_assistant` isn't added (Q1).

- In a read-only family the owner can't reset or delete a calendar (Q10), so a link shared by mistake keeps working until the family subscribes again. Say if reset and delete should stay allowed there, as they only take things away.

## Changelog

- 2026-12-13: first version.
- 2026-12-13: numbered 097–099 from the calendar outbound handoff (cocon-calendar-outbound-handoff-20261213); Depends on linked to existing specs.
- 2026-12-13: built. `outgoing_calendars`, `create_outgoing_calendar`, `reset_outgoing_calendar_link`, `get_outgoing_calendar_plans`. Deviations, per the approved build plan: no new source columns, backfill or MCP change (Q1); the feed function is callable by anon (Q2); the token is kept, owner-only, with no `token_hash` or `revoked_at` (Q4); per-date people (Q7), tick meaning (Q8), owner's language (Q9) and read-only (Q10, FR-013) added. "After N times" series use an upper bound for the window; the feed expands the exact dates. The 2,000 cap is tested end to end in 098. After the security review: a changed date sends only the fields a date shows (never `responsible_member_id`); a date for people who aren't ticked goes out as a cancelled date; a series that isn't ticked sends only its ticked dates and no repeat rule. Deleting a calendar is permanent and not in the activity log, like other personal settings (`ai_permissions`): it stops the link at once.
