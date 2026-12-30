# 118 — Notifications for lists you follow

**Status**: Built · **Depends on**: 115 (following every kind), 112 (Trakt sync), 046 and 059 (notifications, quiet hours), 104 (summary)

Following a list turns on a notification when its maker adds something. Each person can turn all of them off, or one list. Layout and copy: `design/ui/OC-RecipeLists.md` (binding), sources `OC-NotifLockList`, `OC-NotifSettingsLists`, `OC-FollowedListNotif`.

## Functional requirements

- **FR-001 Who.** The member who tapped Follow. Others in the family can turn it on for themselves in the list's settings. Stored per member and list (`add-table` skill; private to the member). Lists followed before this spec: on for the member who followed.
- **FR-002 What.** Items added to a followed list: recipes, titles, wish items. Not removals, edits, name changes, or what was there when it was followed.
- **FR-003 When.** 30 minutes after the first new item, so several added in a row make one notification. At most one a day per list, in the family's home time zone; what comes later waits for the next day's. During quiet hours it waits until they end.
- **FR-004 Words.** Title: the list's name. Body: "{maker} added {n} recipes: {a} and {b}", with up to two names, then "and {n} more". One item: "{maker} added {a}". In the phone's language; names aren't translated. Tapping opens the list.
- **FR-005 Notifications page.** A group "Lists you follow" after To-dos: "When something new is added", hint "At most once a day for each list". Per phone, on by default, like the page's other switches. Quiet hours' hint becomes "To-dos and list news wait until morning. Timers and plan reminders still ring."
- **FR-006 A followed list's settings.** "Tell me about new recipes" (titles, items), hint "At most one notification a day". When FR-005's switch is off it shows off, with the hint "Turned off in Notifications", which opens that page.
- **FR-007 Permission.** On an iPhone that hasn't been asked, the first Follow shows the existing ask sheet with its own line. Saying no still follows.
- **FR-008 Sending.** A job in `apps/notifier`, claimed before sending so nobody gets it twice, like to-dos. Leaves out a list that ended, was taken down or was unfollowed meanwhile. A list notification never joins 104's summary.
- **FR-009 Payload.** New kind `list_news`; `NotificationRoute` allows `/lists/<uuid>` and nothing wider.

## Success criteria

- **SC-001** Ten recipes added in 20 minutes, then five that afternoon: one notification that day, one the next.
- **SC-002** Added at 23:00 with quiet hours 21:00–08:00: sent at 08:00.
- **SC-003** Two members of a family, one followed: only that one is notified.
- **SC-004** Following a list of 40 recipes sends nothing.

## Tracking (PostHog)

| Event | When | Properties |
| --- | --- | --- |
| `list_news_sent` (server) | a notification sent | `type`, `count` |
| `notification_opened` (existing) | tapped | `kind` gains `list_news` |
| `notification_settings_changed` (existing) | the page's switch | gains `lists_on` |
| `list_news_changed` | one list's switch | `on` |
| `notifications_ask_shown`, `notifications_permission_result` (existing) | the ask sheet | `trigger` gains `follow` |

## Warnings and errors

- The switch failed to save: "Couldn't save. Try again." and it goes back.
- iPhone app only, like every notification. On the web the list's switch is hidden.

## Decisions

- On by default when you follow, off in Notifications. *(Gabriel, 2026-12-29)*
- Only the person who followed; once a day per list; one switch for all and one per list; movie lists too. *(told to Gabriel 2026-12-29)*
- Lists already followed: on, for the person who followed. *(default accepted)*

## Changelog

- 2026-12-29: Written from the hand-off cocon-recipe-lists-sharing-handoff-20261229.
- 2026-12-29: Gabriel accepted every default.
- 2026-12-30: Built. Choices the spec left open:
  - **New** means its maker listed it since the family's copy last synced, and since this member followed or turned the switch on. What comes back within a day (its maker's Undo) isn't new; later, one added again is.
  - **When** (NC-40): the 30 minutes start when the item reaches the family's list. The next day starts at midnight in the family's home time zone, so without quiet hours the day's notification can come just after it.
  - Nothing over 3 days old is told: a phone registered or turned back on later isn't told all it missed. A family with no home time zone gets nothing, as for reminders.
  - Following again turns the switch back on. What came before it is no news to the others in the family either. Making a copy never turns it on. A list kept to Only me is told to whoever made it only.
  - A Trakt list renamed with words we don't show sends nothing.
  - An iPhone that said "Not now" shows the list's switch on, though nothing arrives until notifications are on (L257).
  - The switch also shows as "Turned off in Notifications" when they're off in iPhone Settings.
  - French and Spanish bodies have no verb ("Les Martin : 2 nouvelles recettes, …"), so they're right for one maker or several.
  - The two new sheet lines (FR-007) are written here: "Hear about new things", "Turn on notifications to know when something new is added to a list you follow, at most once a day for each list."
