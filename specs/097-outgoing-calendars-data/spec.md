# 097 — Outgoing calendars: data and Plan source

**Status**: Ready · **Depends on**: 004 (`source` on every row, `_stamp_row`), 023 + 026 (which assistant wrote a row: `oauth_client_sources`, activity log), 033 (members, Everyone, Others), 034 (calendar engine: recurrence, slots, visibility), 035 (events data and RLS), 043 (private and surprise), 044 (MCP calendar tools)

Adds what the feed (098) and the screens (099) need: a `source` on every Plan, and a table for each member's outgoing calendars. No UI, no endpoint.

Naming: the app calls events "Plans" and reminders "To do". Code and tables keep their current names.

## Functional requirements

- **FR-001** Add `source` to the Plans/events table: enum `app | assistant | integration`, not null, default `app`. `integration` is reserved for future import (not used in this feature).
- **FR-002** Add `source_assistant` to the same table: enum `claude | chatgpt | gemini`, nullable. Must be null unless `source = assistant`.
- **FR-003** The MCP server sets `source = assistant` and `source_assistant` on every Plan it creates, from the connected client. Unknown client → `source = assistant`, `source_assistant` null.
- **FR-004** Plans created in the app set `source = app`. Editing a Plan never changes its `source`.
- **FR-005** Backfill existing Plans: use the existing "made through an assistant" attribution if present; otherwise `app`.
- **FR-006** New table `outgoing_calendars`:
  - `id` uuid pk, `family_id`, `owner_member_id`
  - `name` text (1–60 chars)
  - `include_people`: member ids + `everyone` and `other` flags (pick the shape that matches how Plans store their people)
  - `include_sources`: array of `source`, default `{app, assistant}`
  - `include_own_private` bool default true
  - `include_secret` bool default false
  - `include_notes` bool default true
  - `token_hash` text unique (SHA-256 of the token; the token itself is never stored)
  - `revoked_at`, `created_at`, `updated_at`
- **FR-007** Default people for a new calendar: the owner + Everyone.
- **FR-008** RLS: only the owner can select, insert, update or delete their outgoing calendars. `token_hash` is never returned to the client (use a view or column grants).
- **FR-009** RPC `create_outgoing_calendar(...)` returns the plain token once, at creation. RPC `reset_outgoing_calendar_link(id)` sets a new hash and returns the new token once. The old token stops working immediately.
- **FR-010** Server-side function `get_outgoing_calendar_plans(token)` (service role only, used by 098) returns the Plans for a calendar, applying all rules in FR-011.
- **FR-011** Selection rules:
  - by who the Plan is **for** (its people), not who created it
  - only Plans whose source is in `include_sources`
  - window: 3 months back to 12 months ahead (repeating Plans whose rule overlaps the window)
  - the owner's own private Plans only if `include_own_private`
  - other members' private/"Busy" Plans: never
  - Plans kept secret from the owner: never
  - other secret Plans: only if `include_secret`
  - deleted Plans and To dos: never
- **FR-012** Removing a member from the family deletes their outgoing calendars.

## Success criteria

- **SC-001** Every Plan has a `source`; assistant-made Plans show the assistant's name.
- **SC-002** A member can't read or change another member's outgoing calendars (RLS test).
- **SC-003** `get_outgoing_calendar_plans` passes a test for each rule in FR-011.
- **SC-004** After a reset, the old token returns nothing.

## Tracking (PostHog)

| Event | When | Properties |
| --- | --- | --- |
| `plan_created` (existing, if any) | Plan created | add `source`, `source_assistant` |

## Warnings and errors

- A name that's empty or over 60 chars → "Give your calendar a name (up to 60 characters)."
- Token collisions: retry generation; never surface to the user.

## Needs your attention

- Defaults chosen: people = me + Everyone, sources = both, private on, secret off, notes on.
- If Plans already store a "created via" field, reuse it instead of adding `source_assistant`, and say so.

## Changelog

- 2026-12-13: first version.
- 2026-12-13: numbered 097–099 from the calendar outbound handoff (cocon-calendar-outbound-handoff-20261213); Depends on linked to existing specs.
