# 079 — Feature usage tracking

**Status:** Ready to build
**Depends on:** 003 (families and members: `families`, `members`), 033 (members without the app), 023, 024, 044, 060 (MCP write tools)

Records which features each household actually uses, so the check-in survey (081) can ask about the right things. This is product data stored in Supabase, separate from PostHog analytics, because the selector needs to read it server-side per household.

## Functional requirements

- **FR-001 Feature keys.** Add `src/feedback/features.ts` exporting `FEATURES`, a typed list of feature keys: `recipes`, `groceries`, `cooking_mode`, `calendar`, `reminders`, `assistant`. New features add their key here. (No `menu` key: in this app Menu is the Apps and Settings tab, and there is no meal planning yet. A meal-planning key comes with that feature.)
- **FR-002 Table `feature_usage_events`.** `id`, `family_id`, `member_id`, `feature` (one of `FEATURES`), `action` (text, e.g. `session_started`), `via` (`app` | `assistant`), `occurred_at` (timestamptz, default now). Index on (`family_id`, `occurred_at`). RLS: members insert rows for their own household only; nobody reads from the client.
- **FR-003 `track(feature, action)`.** One helper for the app (client) and one for the server/MCP server, same signature. Fire-and-forget: a failed insert never blocks or errors the user action.
- **FR-004 Where to call it.**
  - Client, for things only the app sees: opening cooking mode (`cooking_mode.session_started`), starting a timer (`cooking_mode.timer_started`), viewing a recipe (`recipes.viewed`), opening the calendar (`calendar.opened`).
  - Server, for writes: recipe created/edited, grocery added/checked, event created, reminder created/completed.
  - MCP server: every tool that writes calls `track()` with `via = 'assistant'` and `feature = 'assistant'` **plus** the feature it touched (two rows).
- **FR-005 Daily roll-up.** Table `feature_usage_daily`: `family_id`, `feature`, `day` (date, family home time zone), `active_members` (int), `events` (int). Unique (`family_id`, `feature`, `day`). A job at 03:00 (family home time zone, `family_calendar_settings.home_time_zone`) rolls up the previous day. The selector only reads this table.
- **FR-006 Retention.** Delete `feature_usage_events` older than 90 days in the same nightly job. `feature_usage_daily` is kept.
- **FR-007 Usage score.** A function `feature_usage_score(family_id, from, to)` returns per feature: `active_days` (distinct days with any use) and `last_used_day`. Active days, not event counts, is the ranking measure.
- **FR-008 Account deletion.** Deleting a member deletes their `feature_usage_events` rows.

## Success criteria

- **SC-001** Using cooking mode on 3 different days in the last 14 gives `active_days = 3`, however many timers were started.
- **SC-002** A grocery added through ChatGPT counts towards `groceries` and `assistant`.
- **SC-003** Turning the network off while starting a timer never shows an error or delays the timer.
- **SC-004** The nightly job is idempotent: running it twice for the same day gives the same `feature_usage_daily` rows.

## Tracking (PostHog)

| Event | When | Properties |
| --- | --- | --- |
| none | This spec is the tracking layer itself; it adds no PostHog events | |

## Warnings and errors

- No user-facing messages. Failed `track()` calls are logged server-side only, at most once per minute per household.

## Needs your attention

- **Feature list:** defaulted to the 6 keys in FR-001. Add or rename to match the features you consider separate (e.g. timers inside cooking mode).
- **Privacy policy:** add a line saying the app records which features your family uses, to improve it. Required before this ships.

## Changelog

- 2026-11-29 · First version.
- 2026-11-29 · Filed from the hand-off: numbered (R1–R5 → 079–083), names matched to the code (`families`, `family_id`, `assignee_id`, `source`), "Depends on" pointed at real specs, check-ins translated (spec 076), no `menu` feature key, Later and Skip behind a ⋮ on the check-in row.
