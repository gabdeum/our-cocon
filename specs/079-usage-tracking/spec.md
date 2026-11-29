# 079 — Feature usage tracking

**Status:** Ready to build
**Depends on:** 003 (families and members: `families`, `members`), 033 (members without the app), 023, 024, 044, 060 (MCP write tools)

Records which features each household actually uses, so the check-in survey (081) can ask about the right things. This is product data stored in Supabase, separate from PostHog analytics, because the selector needs to read it server-side per household.

## Functional requirements

- **FR-001 Feature keys.** Add `packages/feedback/features.ts` exporting `FEATURES`, a typed list of feature keys: `recipes`, `groceries`, `cooking_mode`, `calendar`, `reminders`, `assistant`. New features add their key here. (No `menu` key: in this app Menu is the Apps and Settings tab, and there is no meal planning yet. A meal-planning key comes with that feature.)
- **FR-002 Table `feature_usage_days`.** One row per member, feature and day they used it: `family_id`, `member_id`, `feature` (one of `FEATURES`), `day` (date, family home time zone `family_calendar_settings.home_time_zone`, UTC without one). Primary key (`family_id`, `feature`, `day`, `member_id`). The first use that day adds the row; every other use changes nothing, so the table grows with people and days, not with clicks. RLS: nobody reads or writes it from the client.
- **FR-003 `trackUsage(feature)`.** The app calls `track_usage(feature)`, which records the caller's day for their own family. Fire-and-forget: a failed call never blocks or errors the user action. Assistants can't call it, and the app can't record `assistant`.
- **FR-004 Where it's recorded.**
  - App, for things only the app sees: opening cooking mode and starting a timer (`cooking_mode`), viewing a recipe (`recipes`), opening the calendar (`calendar`).
  - Database triggers, for every write by a member to their own family, from the app or an assistant: recipes, grocery items, events and reminders (adding, changing, ticking off, deleting). Once per statement, so a bulk write is one record. Writes without a member (the notifier, the purge) don't count.
  - An assistant's write also records `assistant` (two rows).
- **FR-005 First and last day.** Table `feature_usage_features`: `family_id`, `feature`, `first_day`, `last_day`, brought up to date by the nightly purge and kept when old days go. `feature_usage_seen(family_id)` gives each feature ever used with its first and last day, so the selector knows a feature that was never used.
- **FR-006 Retention.** The nightly purge (`scripts/purge-deleted.ts`, `purge_feature_usage()`) updates `feature_usage_features`, then deletes `feature_usage_days` over 120 days old.
- **FR-007 Usage score.** A function `feature_usage_score(family_id, from, to)` returns per feature: `active_days` (distinct days with any use) and `last_used_day`. Active days, not event counts, is the ranking measure.
- **FR-008 Account deletion.** Deleting a member deletes their `feature_usage_days` rows.

## Success criteria

- **SC-001** Using cooking mode on 3 different days in the last 14 gives `active_days = 3`, however many timers were started.
- **SC-002** A grocery added through ChatGPT counts towards `groceries` and `assistant`.
- **SC-003** Turning the network off while starting a timer never shows an error or delays the timer.
- **SC-004** Using a feature many times in a day adds one row for that member and day.

## Tracking (PostHog)

| Event | When | Properties |
| --- | --- | --- |
| none | This spec is the tracking layer itself; it adds no PostHog events | |

## Warnings and errors

- No user-facing messages. A failed record is logged as a database warning, or in the app's console at most once a minute.

## Needs your attention

- **Feature list:** defaulted to the 6 keys in FR-001. Add or rename to match the features you consider separate (e.g. timers inside cooking mode).
- **Privacy policy:** add a line saying the app records which features your family uses, to improve it. Required before this ships.

## Changelog

- 2026-11-29 · First version.
- 2026-11-29 · Filed from the hand-off: numbered (R1–R5 → 079–083), names matched to the code (`families`, `family_id`, `assignee_id`, `source`), "Depends on" pointed at real specs, check-ins translated (spec 076), no `menu` feature key, Later and Skip behind a ⋮ on the check-in row.
- 2026-11-30 · Built, and redesigned for scale with Gabriel: one row per member, feature and day instead of an event log with a nightly roll-up (FR-002 to FR-006 rewritten, SC-004 changed). The selector only needs active days, the last day used and whether a feature was ever used, so the table stays small (at most 6 rows per person per day), each write statement adds one "insert if missing" (statement-level triggers, no lock held on a shared row), and no new job is needed. Counts and actions aren't kept (PostHog has those). Also, as agreed in `specs/BUILD-PLAN-feedback-surveys.md`: the helper is `trackUsage(client, feature)` in `apps/app/lib/usage.ts`, not `track()` (Q1); the keys are in `packages/feedback/features.ts` and the `usage_feature` enum (Q2); writes are recorded by database triggers, so the MCP server is unchanged (Q3); old days go in the nightly purge.
