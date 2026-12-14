# 104 — Several reminders at once, as one notification

**Status**: Built 2026-12-14 · **Depends on**: 046 (`apps/notifier`, `packages/notify`), 049 (event reminders), 059 (reminders to do), 076 (languages)

No screen: iOS draws the notification. Copy: `design/ui/OC-Notifications.md` › "Several at once (104)".

Gabriel's feedback: mornings bring many notifications at once (09:00's "Today" and "Still to do", 07:30's "Morning of", everything held until the end of quiet hours), which is overwhelming.

## Functional requirements
- **FR-001 When.** Each tick (every minute), the event reminders (049) and reminders to do (059) due on one phone at that moment are counted, per phone (what the phone turned off is neither sent nor counted). From **4**, that phone gets one summary in their place; up to 3 still come one by one. Check-ins (082) and timers are never bundled.
- **FR-002 Words.** Title: how many to-dos and plans, "{n} to-dos and {m} plans" (either part left out when 0; "1 to-do", "1 plan"). Body: the first 3 titles, to-dos first, then plans, separated by commas, then "+{n} more" for the rest. In the person's language (their setting, or on Automatic the phone's): French "3 tâches et 2 activités", "+2 autres"; Spanish "3 pendientes y 2 planes", "+2 más". No actions on it (Done and snooze stay on single reminders).
- **FR-003 Tap.** Opens Home (`/`), where Today's plans and My to-dos list them. In the app (open): the same banner as other reminders, its button opens Home.
- **FR-004 Once.** Each reminder in it is claimed before sending as before (049, 059), so it never comes again on its own; each is logged in `notification_log` against the summary's ticket, so receipts still turn off phones Apple no longer accepts.

## Success criteria
- **SC-001** `packages/notify/notifier.test.ts`: 4 on a phone are one summary, each logged against its ticket; 3 come one by one; a check-in is never bundled; a phone with to-dos off counts only its plans.
- **SC-002** `packages/reminders/notifications.test.ts`: the words in English, French and Spanish.
- **SC-003** `apps/notifier/src/outbox.test.ts`: a tick's sends wait for its end, then go together; the person's language wins over the phone's.

## Analytics
| Event | Properties |
| --- | --- |
| `notification_summary_sent` (server) | todos, plans (counts only, never titles) |

`event_reminder_sent` and `reminder_notification_sent` are now tracked when the reminder is handed to the tick's outbox, before Expo answers (they were after). `notification_opened` gains the kind `summary`.

## Decisions
- 4 or more at once (Gabriel, 2026-12-14). Change `SUMMARY_FROM` in `packages/reminders/notifications.ts`.
- Bundled per phone, at the same tick only: no waiting to gather reminders across minutes, so nothing is delayed.

## Changelog
- 2026-12-14: Built. `packages/notify` gains `sendMany(notifications, bundle)` (`send` is one of them); `apps/notifier/src/outbox.ts` holds the reminders and todo jobs' sends until the `outbox` job at the end of the tick. `PushPayload` accepts kind `summary` and route `/`. The app needs an update (`pnpm update:prod`) to open Home from a summary; before it, a tap opens the app where it was.
