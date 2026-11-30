# 083 — Check-in email, admin override and results

**Status:** Built (PR pending)
**Depends on:** 082; 029 (Menu › Settings, for the Admin row). Email: no spec yet; Resend is used today only for sign-in emails over SMTP (constitution, `supabase/config.toml`) and server alerts, so this spec sends the app's first own email

Emails every founder member when a check-in opens, gives you (the app owner) an override for your own family to test, and adds SQL views to read the results.

## Functional requirements

### Email

- **FR-001 Send.** When 081 creates an instance, send each recipient with an email address, through Resend from `hello@ourcocon.com` (verified domain): subject "Got 1 minute? Tell us how Cocon is working for you". Template: `design/screens/OC-CheckinEmail.dc.html` (React Email or the existing email template system, same copy and colours). Sets `survey_recipients.emailed_at`. Subject and body go out in the member's language (`members.language`, spec 076).
- **FR-002 Link.** Button "Answer in the app" → `https://app.ourcocon.com/checkin/:instanceId?m=<token>`. `token` = signed (HMAC, server secret) `instance_id + member_id`, valid until `expires_at`. It only tells the app which check-in to open; the user still signs in as usual. On iPhone the link opens the app (universal links), else the web app.
- **FR-003 Unsubscribe.** Footer link sets `members.checkin_email_opt_out = true` (one click, no sign-in, signed link). It stops check-in emails only; the reminder and push stay. Add the `List-Unsubscribe` header.
- **FR-004 No email** if the member opted out, has no email, or the instance is `source = 'override'` with the email channel off (FR-007).

### Admin override

- **FR-005 App admin.** `is_app_admin` on the user profile table (bool, default false), set by hand in SQL for your account. This is an app-owner flag, not a family role (families still have no admin roles).
- **FR-006 Table `survey_overrides`.** `family_id` (PK), `paused` (bool), `cadence_days` (int, null = 14), `ignore_coverage` (bool), `forced_sets` (jsonb list of `feature.scenario`), `channels` (jsonb `{reminder, push, email}`, all true by default), `updated_by`, `updated_at`. RLS: only app admins read/write.
- **FR-007 Effects.** 081's selector reads the household's override: `paused` → never due; `cadence_days` replaces 14; `ignore_coverage` → coverage is ignored when picking; `forced_sets` → used first, in order, then the normal pick fills up to the limits, and the list is cleared after use. Channels off skip creating the reminder, the push or the email.
- **FR-008 Admin screen.** Settings › Admin › Family check-ins, visible only when `is_app_admin`. See `design/screens/OC-AdminCheckins.dc.html`: pause switch, "Ask answered questions again" switch, how-often stepper (1–60 days), "Ask these next" chips with "+ Add questions" (picker listing every module's scenarios), channel toggles, "Send a check-in now", "Preview a form", "Reset our check-in history".
- **FR-009 Send now.** Expires any open instance for your household, then runs the selector for it immediately with `source = 'override'`.
- **FR-010 Preview.** Lists every module scenario; opens the form with that set in preview mode: nothing saved, no coverage, banner "Preview, answers aren't saved".
- **FR-011 Reset.** Confirmation dialog, then deletes your household's `survey_coverage`, `survey_responses`, `survey_recipients` and `survey_instances`.
- **FR-012 Tagging.** Instances created while your household has an override row get `source = 'override'`, so results views exclude them.

### Results

- **FR-013 SQL views** (no UI), all excluding `source = 'override'`:
  - `checkin_results_by_question`: question_id, feature, scenario, version, type, answers count, average (rating), counts per option (choice/top_n/yes_no).
  - `checkin_text_answers`: question_id, feature, answered_at, value. No member or household id, to keep reading them anonymous.
  - `checkin_response_rate`: per instance week, sent, opened (from `in_progress`/`done`), done, skipped.
- **FR-014 Access.** Views readable only by the `service_role` / SQL console, never through the client API.

## Success criteria

- **SC-001** An email link opens the right check-in for the right member after sign-in.
- **SC-002** Unsubscribing stops emails from the next check-in and nothing else.
- **SC-003** "Send a check-in now" puts a check-in in your Home reminders within 1 minute.
- **SC-004** Your family's answers never appear in the results views.
- **SC-005** The Admin screen and the override table can't be reached by a non-admin account (403 from the API, row hidden in Settings).

## Tracking (PostHog)

| Event | When | Properties |
| --- | --- | --- |
| `checkin_email_sent` | Resend accepts | `instance_id` |
| `checkin_email_unsubscribed` | Unsubscribe link | |
| `admin_checkin_sent_now` | Send now | `forced_sets` |
| `admin_checkin_reset` | Reset confirmed | |

## Warnings and errors

- Resend fails: retry 3 times with backoff, then log. The check-in still goes out by reminder and push.
- Reset dialog: title "Reset our check-ins?", body "This deletes your family's check-in answers and history. Real families aren't affected." Buttons "Reset" (danger) and "Cancel".

## Needs your attention

- **Sender address:** `hello@ourcocon.com` assumed. Change if you use another.
- **Anonymous text view:** `checkin_text_answers` hides who wrote what. Add `family_id` if you want to follow up with a family.
- **Resend key in the notifier:** the notifier uses the same Resend key as sign-in emails and alerts. Optionally make a "Sending access" key for `ourcocon.com` only and seal it for the notifier.
- **Cloudflare rate limit:** add `/functions/v1/checkin-unsubscribe` to the "Signed-out pages" rule (docs/operations.md › After the first deploy, step 5).

## Changelog

- 2026-11-29 · First version.
- 2026-11-29 · Filed from the hand-off: numbered (R1–R5 → 079–083), names matched to the code (`families`, `family_id`, `assignee_id`, `source`), "Depends on" pointed at real specs, check-ins translated (spec 076), no `menu` feature key, Later and Skip behind a ⋮ on the check-in row.
- 2026-11-30 · Built. Deviations:
  - **Email link** is `/checkin/<id>?entry=email`, without the `?m=` token (FR-002): the path already names the check-in, a link opened signed out comes back after sign-in (spec 054), and another member's link opens your own (082).
  - **Unsubscribe link** carries a random per-recipient token (`survey_recipients.unsubscribe_token`, readable only by that member) instead of an HMAC (FR-003), so there's no link secret to keep on the server. It's the `checkin-unsubscribe` Edge Function (GET from the footer, POST for the mail app's one-click unsubscribe).
  - **App admin** is an `app_admins(user_id)` table and `is_app_admin()`, not a column (build plan Q7: members can edit their own row).
  - **Send now** sets `survey_overrides.send_requested_at`; the notifier's next minute runs the selector (it needs the service role's usage data). The request and `forced_sets` are cleared after.
  - **Security review:** the footer link (GET) changes nothing and shows a "Stop check-in emails" button, because mail scanners open every link; that button and the mail app's own one-click unsubscribe (POST) stop the emails. `is_app_admin()` is never true for an AI assistant's token. The endpoint is in Cloudflare's "Signed-out pages" rate limit (docs/operations.md). Reset deletes for good, with no activity row: check-in answers are feedback, not family content.
  - **`checkin_email_unsubscribed`** is sent by the notifier (Edge Functions have no PostHog key on the server), once per use of the link.
  - **Email** is plain HTML and text from `packages/feedback/email.ts`, no React Email. Its intro says "the things your family used most these past 2 weeks" only when every set is `heavy` or `light`.
  - **Admin screen:** usual TopBar and heading; no info icon on the callout (none in the design system, 032-later L186); copy not drawn is in `design/ui/OC-AdminCheckins.md`. New component: `RemovablePill` (with `AddPill`).
  - The email's founders card shows a 🎁 emoji where the drawing has a gift icon: email clients don't show SVG reliably.
  - Forced sets (FR-007) never repeat a feature in one check-in: a second set for a feature already picked is passed over (the usual pick already had one set per feature).
  - Locally, check-in emails always go to Mailpit; on servers the notifier gets the Resend key from cocon-deploy (`infra/VERSION` 14).
