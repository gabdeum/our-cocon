# Build plan: feedback check-ins (specs 079–083)

The single source of truth for building the feedback surveys handoff. Read this first after a `/compact`, then carry on with the first unticked PR.

Placeholders: R1 → 079, R2 → 080, R3 → 081, R4 → 082, R5 → 083. Handoff PR (specs and design only): "Feedback check-ins: specs and design", branch `handoff/cocon-feedback-surveys-handoff-20261129-3`.

## Rules for every PR
- **One spec per PR, built in order.** Each depends on the one before, which isn't merged yet, so it branches from the previous PR's branch (the first from the handoff branch) and says so in its description.
- **Build:** `/build-spec NNN`, then `pnpm check`, the `security-reviewer` subagent (every one touches RLS or user data), and the `reviewer` subagent.
- **Paperwork:** a Changelog line in the spec, updates to `032-later`, the new events listed in the PR, and "How to test on dev" in the PR and in the final message.
- **After opening the PR:** tick it below with its link and decisions, then `/compact` (or stop and ask Gabriel to run it).
- **Never merge.** Stop and ask Gabriel when a decision isn't covered here.

## Decisions (Gabriel, 2026-11-29)
- **A1 Names:** the specs use the code's names: `families`, `family_id`, `assignee_id`, `source`. Already applied in the specs.
- **A2 No `menu` feature key** (Menu is the Apps and Settings tab; there's no meal planning). 6 keys. Already applied.
- **A3 Later and Skip:** behind a ⋮ on the check-in row, which opens a menu sheet. The drawn row (OC-CheckinReminderRow) has no ⋮; the UI doc is the source for it.
- **A4 Translations:** check-ins are translated in full: questions, options, intros, push and email in en, fr and es (spec 076).

Defaults accepted with the plan (2026-11-29):
- **Q1 Name:** `trackUsage(client, feature)`, not `track()`. PostHog already uses `tracker.track(...)` (`packages/schemas/analytics.ts`).
- **Q2 Where things live:** in `packages/feedback`: `features.ts`, `define.ts`, `closing.ts`, `modules/<feature>.ts`, `registry.ts`, `select.ts`.
  - The specs' `src/feedback/…` and `src/features/<f>/feedback.ts` paths don't exist in this repo.
  - The selector runs in the notifier and the form runs in the app, so both need a shared package.
- **Q3 Tracking writes:** DB triggers on recipes, grocery items, events and reminders track the writes. The trigger reads `_request_source()`, so an assistant write gives two rows (`assistant` and the feature).
  - The app writes straight to Supabase (there's no app server), so triggers are the one place that catches every write.
  - 081 FR-005's "has a `track()` call" check accepts a client `trackUsage('<f>'` call or a trigger mapping.
- **Q4 Jobs:** the selector, expiry, pushes and email are new jobs in the notifier's 1-minute tick loop (`apps/notifier/src/worker.ts`). Each runs at family-local times from `family_calendar_settings.home_time_zone`. There is no pg_cron.
- **Q5 Frozen content:** `survey_instances` stores a snapshot of the chosen questions (all languages), and the form renders from it. Modules keep no `versions` history.
- **Q6 Expired check-ins:** their reminders are hard-deleted, so they never appear in Recently deleted.
- **Q7 App admin:** a table `app_admins(user_id)` plus an `is_app_admin()` function, written by the service role only. Members can update their own `members` row, so a column there wouldn't be safe.
- **Q8 Founders columns:** `families.founders_*` can only change through the functions (column updates revoked), so nobody can skip the cap.
- **Q9 Founders' circle row:** Settings › Family shows it to founders only.
- **Q10 Done screen:** shows the "+1 month free" card without its date line until the entitlements spec exists.
- **Q11 Account deletion:** deleting a member cascades to their `feature_usage_days`, `survey_recipients` and `survey_responses`.
- **Q12 Before release:** a privacy policy line (079) and Resend sender domain setup (083). These are flagged in their PRs and don't block the builds.

## Name check against the code (2026-11-29)
- **Missing today:**
  - `reminders.kind` (added in 082);
  - `reminders.created_via` (use `source`);
  - a "system user" (`created_by = null`).
- **Notes rule:** reminder notes must be 1–5000 characters (spec 073), so check-ins use `null`.
- **Free to use:** nothing named `survey_*`, `feature_usage_*`, `founders_*`, `checkin_email_opt_out` or `is_app_admin` exists yet.
- **Event-reminder names, never touched:**
  - `reminder_deliveries`: event reminders only (spec 049);
  - `reminders_due`: exists only in 049's text; the code names are `reminder_candidates` and `remindersDue`;
  - task pushes use `reminder_nudges` and `todo_candidates`.
- **Push payload:** `packages/schemas/notifications.ts` needs `kind: 'checkin'` and a `/checkin/{uuid}` route in its allow-list.
- **Universal Links:** `/checkin/*` is already covered by `apple-app-site-association`; only its test needs the new path.

## PRs

- [x] **079 Feature usage tracking**: branch `079-usage-tracking`, from the handoff branch. **PR #145** https://github.com/gabdeum/our-cocon/pull/145 (targets main; #144 merged).
  - **Redesigned for scale (Gabriel, 2026-11-30):** one row per member, feature and home day instead of an event log, a roll-up and a notifier job.
    - **`feature_usage_days`:** primary key (`family_id`, `feature`, `day`, `member_id`); an insert that finds the row already there does nothing.
    - **`feature_usage_features`:** each family's first and last day per feature, updated by the nightly purge and kept after it; `feature_usage_seen(family)` adds the recent days (for `never_used`).
    - **Recording:** `track_usage(feature)` from the app; statement-level triggers on insert and update of recipes, grocery items, events and reminders (only for the member's own family); an assistant's write also counts for `assistant`. Only members' writes count.
    - **Retention:** the nightly purge (`purge_feature_usage`) drops days over 120 days old.
  - **For 081:** call `feature_usage_score(family, from, to)` with the service role for active days and the last day used; call `feature_usage_seen(family)` for "never used".
- [x] **080 Founders' circle**: `080-founders-circle`, from main (#145 merged). **PR #146** https://github.com/gabdeum/our-cocon/pull/146.
  - **Security review fixes:** places taken live in `founders_places`, which has no link to `families`, so a deleted household keeps its place taken. The database refuses a join before day 7 (`founders_not_yet`).
  - **For 081 and 082:** "is a founder" is `isFounder(family)` in `@cocon/schemas`: joined and not left. 082 FR-008 still has to expire open check-ins on leave.
  - Below, the original plan:
  - **Migration:**
    - `families.founders_joined_at`, `founders_left_at`, `founders_invite_dismissals`;
    - `join_founders_circle`, `founders_places_left`, `leave_founders_circle`, `dismiss_founders_invite` (Q8).
  - **App:**
    - `FoundersInviteHost` at the root (the `TravelHost` pattern; hidden on `recipes/[id]/cook`) with a `BottomSheet`;
    - the Settings › Family row and its leave `Dialog` (Q9);
    - strings in en/fr/es; 5 events.
  - **Tests:** 101 joins at once → 100 founders.
- [x] **081 Feedback modules and selector**: `081-feedback-modules-and-selector`, from main (#146 merged). **PR #147** https://github.com/gabdeum/our-cocon/pull/147.
  - **For 082:**
    - Render the form from `survey_instances.snapshot` (parse it with `CheckinSnapshot` from `@cocon/feedback`); the intro's `{activeDays}` comes from each set's `activeDays`.
    - Add removing the check-in reminders to `expire_survey_instances` (Q6), and write `survey_coverage` on a household's first answer in a set (032-later L176).
  - **Added:** `survey_checks` (looked at once per home day); 079's purge now locks the families it rolls up.
  - Below, the original plan:
  - **Package:** `packages/feedback`:
    - `defineFeedback`, the question types and the closing question;
    - 6 modules in en/fr/es;
    - the registry and its test;
    - `select.ts` (pure).
  - **Migration:** `survey_coverage`, `survey_instances` (snapshot, Q5).
  - **Notifier:** the selector job at 09:00.
  - **Events:** `checkin_created`, `checkin_skipped_nothing_left`.
  - **Tests:** SC-001–005.
- [x] **082 Check-in form and check-in reminder**: `082-checkin-form-and-reminder`, from main (#147 merged). **PR #148** https://github.com/gabdeum/our-cocon/pull/148.
  - **Security review fixes:**
    - a restrictive policy keeps each check-in reminder to its own member and away from assistants;
    - a trigger stops occurrences on check-ins;
    - answers are checked the same way in the database and the app.
  - **For 083:**
    - the email links to `/checkin/<id>?entry=email`, and the route already reads `entry`;
    - `survey_recipients.emailed_at` exists;
    - the first sender is `survey_instances.first_completed_at` / `first_completed_by` (FR-014, for the entitlements spec).
  - Below, the original plan:
  - **Migration:**
    - `reminders.kind`, `survey_instance_id`;
    - `survey_recipients`, `survey_responses`;
    - submit and skip functions; coverage on the first answer; expiry (Q6).
  - **Keep check-ins out of:** `todo_candidates`, the MCP reminder tools and the activity log. Home SQL puts check-ins first in Today.
  - **UI:**
    - `CheckinReminderRow` with its ⋮ menu (A3);
    - a non-tickable variant of the calendar reminder rows;
    - `app/checkin/[instanceId].tsx` (`card(presentation.fullScreen)`, `FormScreen card`);
    - the question widgets, the progress bar and the done screen (Q10).
  - **Notifier:** a `checkins` job sends the creation push and the day-3 follow-up (in the member's language, respecting quiet hours) and the `checkin_completed` server event.
  - **Push schema:** `kind: 'checkin'` and the `/checkin/{uuid}` route.
  - **Events:** 7.
- [x] **083 Check-in email, admin override and results**: `083-email-admin-results`, from main (#148 merged). **PR #149** https://github.com/gabdeum/our-cocon/pull/149.
  - **Decisions:** link `?entry=email` (no `?m=` token); a random unsubscribe token instead of an HMAC (no `CHECKIN_LINK_SECRET`); Send now via `send_requested_at` and the notifier's next minute; the unsubscribe event sent by the notifier.
  - Below, the original plan:
  - **Migration:**
    - `app_admins` and `is_app_admin()` (Q7);
    - `survey_overrides`;
    - `members.checkin_email_opt_out`;
    - 3 results views (service role only).
  - **Screen:** `/settings/admin-checkins` and an admin-only Menu row. Needs a new removable chip (`add-component`).
  - **Notifier:** Resend email in the member's language.
  - **Edge Function:** `checkin-unsubscribe` (one click, `List-Unsubscribe`).
  - **Secrets:** `RESEND_API_KEY` and `CHECKIN_LINK_SECRET`, with step-by-step setup in `docs/operations.md`.
  - **Events:** 4.
