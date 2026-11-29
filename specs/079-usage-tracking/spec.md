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
- 2026-11-29 · Built. Deviations agreed in `specs/BUILD-PLAN-feedback-surveys.md`:
  - **Helper:** `trackUsage(client, feature, action)` in `apps/app/lib/usage.ts`, not `track()`, because PostHog's `tracker.track` already exists (Q1). It takes the Supabase client first, like the app's other data helpers.
  - **Feature keys:** in `packages/feedback/features.ts` (Q2), and the `usage_feature` enum in the database; a type test keeps the two the same.
  - **Writes:** recorded by database triggers on recipes (created, edited), grocery items (added, checked), events (created) and reminders (created, completed), not by app or MCP code (Q3). The app writes straight to Supabase, so the triggers catch the app and every assistant in one place. An assistant's write adds its feature row and an `assistant` row, both `via = 'assistant'`. The MCP server is unchanged.
  - **Who counts:** only a member's own writes, not the notifier's, the purge's or the seed's.
  - **Members:** add their own rows (the feature and action only, the rest is filled in) and read none. The same use by the same member within 10 seconds is recorded once, so nobody can flood the table (security review).
  - **Roll-up:** `feature_usage_rollup()` runs as the notifier's `usage` job each minute (Q4). It does each family once its day ends at 03:00 at home (UTC without a home time zone). It catches up at most 90 days, and purges events over 90 days old.
  - **Failures:** a failed record is logged as a database warning, or once a minute in the app's console; it never fails the user's action.
