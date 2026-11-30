# 082 — Check-in form and check-in reminder

**Status:** Ready to build
**Depends on:** 081; 056 (reminders data: `reminders` table); 057 (Home reminders card and lists); 058 (reminders in the calendar); 046 and 059 (push, notifier tick, quiet hours); 054 (links open the app); 065 (centred-card presentation)

Each check-in reaches every founder member as a special reminder. Tapping it opens the in-app form instead of ticking it off. A push notification goes out through the reminders notifier.

> Naming: this reuses the `reminders` table from the Reminders specs. Do not touch "event reminders" (`reminder_deliveries`, `reminders_due`), which belong to calendar events.

## Functional requirements

### Check-in reminder

- **FR-001 New columns on `reminders`.** `kind` (`task` | `checkin`, default `task`), `survey_instance_id` (nullable, FK `survey_instances`). Existing rows are `task`.
- **FR-002 Recipients.** Table `survey_recipients`: `instance_id`, `member_id`, `status` (`pending` | `in_progress` | `done` | `skipped`), `pushed_at`, `emailed_at`, `completed_at`. One row per member of the household who has an account. Members without the app get nothing.
- **FR-003 Create.** When 081 creates an instance, create per recipient one reminder: `kind = 'checkin'`, title "2-minute check-in", notes `null`, `assignee_id` = that member, `due_at` = today, `has_time = false`, `repeat_rule = null`, `rollover = 'none'`, `source = 'app'`, `created_by = null` (no system user).
- **FR-004 Display.** On Home and in the reminders lists, a `checkin` reminder uses the row in `design/screens/OC-CheckinReminderRow.dc.html`: honey icon disc with a speech-bubble icon, title, sub-line "<Feature A> and <feature B> · N questions" (from the instance's set labels), sage "+1 month" tag, chevron. It sorts first in Today. It also shows on the calendar like any reminder due that day.
- **FR-005 Tap = open the form.** The row has no tick box. Tap opens `/checkin/:instanceId`. A ⋮ button on the row (task rows have no swipe or ⋮ since spec 058) opens a menu sheet with **Later** (the drawer's snooze choices) and **Skip** (sets the recipient to `skipped`, completes the reminder, records no answers).
- **FR-006 Auto-complete.** Submitting the form sets the recipient to `done` and completes the member's reminder (non-repeating completion, existing logic).
- **FR-007 No nudges.** `rollover = 'none'` means no hourly/daily nudges. Instead, one follow-up push on day 3 if the recipient is still `pending` or `in_progress` (FR-012).
- **FR-008 Expiry.** At `expires_at` (or when the household leaves the circle): instance → `expired`, remaining `pending`/`in_progress` recipients → `skipped`, their reminders are deleted (soft delete, not shown in "Recently deleted").
- **FR-009 Instance completed.** When every recipient is `done` or `skipped`, instance → `completed`.

### The form

- **FR-010 Screen.** `/checkin/:instanceId`. Full-screen on phone; on larger screens it uses the centred-card sheet presentation from the iPad specs. Layout, sizes and copy: `design/ui/feedback-surveys-ui.md` and `design/screens/OC-Checkin.dc.html`.
  - Top bar: close button (saves, returns to where the user came from), progress bar with one segment per question, "2 of 5".
  - Context line (sage callout) per set: the set's `intro`, with `{activeDays}` filled in.
  - Overline = feature label; title = question prompt (28 px).
  - Answer widget per type (UI doc § Question widgets).
  - Bottom: "Next" (ink, 58 px), "Skip this question" link. On the last question "Next" becomes "Send".
- **FR-011 Saving.** Each answer is saved when the user moves on (upsert into `survey_responses`: `instance_id`, `member_id`, `question_id`, `value` jsonb, `answered_at`; unique (`instance_id`, `member_id`, `question_id`)). First save sets the recipient to `in_progress`. Reopening resumes at the first unanswered question. `showIf` is evaluated on the member's own answers.
- **FR-012 Coverage.** On the first saved answer in a set by any member, insert the 081 `survey_coverage` row.
- **FR-013 Done screen.** `design/screens/OC-CheckinDone.dc.html`: check disc, "Thanks, that really helps", one line, honey "+1 month free" card, "Next check-in in about 2 weeks", "Back to home". The "+1 month" card shows only when the entitlements spec reports the extension; until that spec exists, show it as static copy without a date.
- **FR-014 Completion signal.** On submit, emit a server event `checkin_completed(family_id, member_id, instance_id)` that the entitlements spec will consume. Only the first completion per instance per household counts for the household's extension.

### Push

- **FR-015 Push.** At creation, the notifier sends each recipient: title "Got 1 minute?", body "Your family check-in is ready: <feature A> and <feature B>." Deep link `/checkin/:instanceId`. Respects quiet hours (sent at the end of quiet hours if created inside them). Sets `pushed_at`. Push text goes out in the member's language (`members.language`, spec 076), like the other notifications.
- **FR-016 Follow-up.** Day 3 at 18:00 family home time, if still `pending`/`in_progress`: "Your check-in closes in 4 days. It takes about 2 minutes." Once only.

## Success criteria

- **SC-001** Tapping the check-in row opens the form; it can't be ticked from the list.
- **SC-002** Closing the form halfway and reopening it resumes at the next question with earlier answers kept.
- **SC-003** Two members each get their own reminder; one answering doesn't remove the other's.
- **SC-004** A member gets at most 2 pushes per check-in.
- **SC-005** After expiry, no check-in reminder remains anywhere.
- **SC-006** Text questions can be left empty and the form can still be sent.

## Tracking (PostHog)

| Event | When | Properties |
| --- | --- | --- |
| `checkin_opened` | Form opens | `instance_id`, `entry` (`reminder` \| `push` \| `email`) |
| `checkin_question_answered` | Answer saved | `question_id`, `type` |
| `checkin_question_skipped` | "Skip this question" | `question_id` |
| `checkin_closed_early` | Close before sending | `answered`, `total` |
| `checkin_sent` | Send | `answered`, `total`, `duration_s` |
| `checkin_skipped` | Skip from the reminder | |
| `checkin_snoozed` | Later from the reminder | `option` |

## Warnings and errors

- Saving an answer fails: keep it locally, retry on next move; if still failing at Send, toast "We couldn't send your answers. We'll try again when you're back online." and keep the reminder open.
- Opening an expired check-in (old link): "This check-in has closed. Your next one comes in about 2 weeks." with "Back to home".
- Opening another member's check-in link: open your own instead if one exists, else the expired message.

## Needs your attention

- **Skip completes the reminder:** assumed yes, so it disappears. The skipped member's partner can still answer.
- **Extension after the first answer:** FR-014 counts the first member to finish. Open question in the main spec; change if you want everyone to answer.
- **Done screen date:** waits for the entitlements spec.

## Changelog

- 2026-11-29 · First version.
- 2026-11-29 · Filed from the hand-off: numbered (R1–R5 → 079–083), names matched to the code (`families`, `family_id`, `assignee_id`, `source`), "Depends on" pointed at real specs, check-ins translated (spec 076), no `menu` feature key, Later and Skip behind a ⋮ on the check-in row.
- 2026-11-30 · Built. Migration `checkins`: `reminders.kind` and `survey_instance_id`, `survey_recipients`, `survey_responses`, and the functions to save, send, skip and un-skip (Undo); `create_survey_instance` makes each member's reminder, expiry and leaving the circle remove them; check-ins are kept out of nudges, title suggestions, the activity log, usage tracking and assistants (DB guard, `_reminder_state`, MCP). App: `/checkin/[instanceId]`, the check-in row with its ⋮ (Later, Skip with Undo) on Home, the Reminders screen and the calendar; new design-system pieces CheckinRow, ChoiceRow, CheckinOutcome, QuestionProgress, Callout `context`, TextField `tall`, FormScreen `footer`. Notifier: `checkin-pushes` job (FR-015, FR-016). Deviations: expired check-in reminders are hard-deleted (Q6), not soft-deleted (FR-008); FR-014's "server event" is `survey_instances.first_completed_at` / `first_completed_by` (no PostHog event); `survey_recipients.followed_up_at` added so the day-3 push goes once; a check-in reminder is shown only to its own member, is never late, and comes first on Home even before late tasks; "Skip this question" is saved as a null answer so reopening carries on after it; check-in pushes follow the member's Reminders switch (`todo_on`); the done screen shows "+1 month free" without its date line (Q10) and the UI doc's footnote only (not the screen's "Founders' circle · [XX] of 100 families"); the row has the ⋮ the drawing leaves out (A3), sits inside the Home card with rounded corners rather than reaching its edges, and once snoozed says when it's back in place of its features line; the row uses the `chat` icon (L182); the calendar rows keep their usual line (L181).
