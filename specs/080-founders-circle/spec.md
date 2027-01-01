# 080 — Founders' circle

**Status:** Built
**Depends on:** 079; 003 (families and members); 029 (Settings › Family); 065 (sheets on larger screens)

Up to 100 households join the Founders' circle. They get regular in-app check-ins (081–083) and earn extra free time for answering. Once 100 households have joined, the invite disappears and new households only get the standard free month.

> Out of scope: subscriptions, payment and the actual free-time extension. That is the entitlements spec (not written yet). This spec only records who is a founder and emits the "check-in completed" signal that spec will use.

## Functional requirements

- **FR-001 Columns on `families`.** `founders_joined_at` (timestamptz, null = not a founder), `founders_left_at` (timestamptz, nullable).
- **FR-002 Cap.** Constant `FOUNDERS_CAP = 100` in config. A household that left still counts towards the cap (places are not reopened).
- **FR-003 Join function.** Postgres function `join_founders_circle(family_id)`: in one transaction, lock, count households with `founders_joined_at` not null, refuse with `founders_full` when the count is 100 or more, else set `founders_joined_at = now()`. Returns the remaining places. Any member of the household can call it for their own household.
- **FR-004 Places left.** `founders_places_left()` returns `max(0, 100 − count)`. Cached for 5 minutes.
- **FR-005 When the invite shows.** After the household's 7th day since sign-up, on the next app open, if: the household is not a founder, has not dismissed the invite, and places left > 0. Shown once per app open at most, never during cooking mode.
- **FR-006 Invite sheet.** Bottom sheet, see `design/screens/OC-FoundersInvite.dc.html` and `design/ui/feedback-surveys-ui.md`. "Join the circle" calls FR-003. "Not now" dismisses it for good (`families.founders_invite_dismissals` int).
- **FR-007 Full.** If FR-003 returns `founders_full`, close the sheet and show a toast: "The Founders' circle just filled up. Thanks for your interest!" and stop showing the invite.
- **FR-008 Leave.** Settings › Family › Founders' circle row with "Leave the circle" (confirmation dialog). Sets `founders_left_at`; open check-ins expire immediately (082 FR-008).
- **FR-009 Free trial.** Households who are not founders keep the standard 1-month free trial. Nothing changes for them in this spec.

- **FR-010 Join from Plan.** Menu › Plan shows a Founders' circle group to a household that never joined, from its 7th day and while places are left: "Join the Founders' circle", with the places left. It opens the invite sheet (FR-006); "Not now" there only closes it and counts nothing.

## Success criteria

- **SC-001** 101 simultaneous join calls result in exactly 100 founders.
- **SC-002** A household sees the invite by itself until its first "Not now", and never after joining or after the circle is full.
- **SC-003** Leaving stops all check-ins from the next selector run.

## Tracking (PostHog)

| Event | When | Properties |
| --- | --- | --- |
| `founders_invite_shown` | Sheet opens | `places_left`, `source` (app_open, settings) |
| `founders_invite_dismissed` | "Not now" | `dismissal_count` |
| `founders_joined` | Join succeeds | `places_left` |
| `founders_join_full` | Join refused, circle full | |
| `founders_left` | Leave confirmed | `days_in_circle` |

## Warnings and errors

- Join fails for any other reason: "We couldn't add you right now. Try again in a moment." Sheet stays open.
- Leave dialog: title "Leave the Founders' circle?", body "Check-ins stop, and your place goes to nobody else. Free time you've already earned stays." Buttons "Leave" (danger) and "Stay".

## Needs your attention

- **Invite timing:** defaulted to after day 7, so families invited have actually used the app. Change if you want it at sign-up.
- **Leaving keeps earned free time:** assumed yes. The entitlements spec must honour it.
- **Places don't reopen** when a household leaves. Change FR-002 if you want them to.

## Changelog

- 2026-11-29 · First version.
- 2026-11-29 · Filed from the hand-off: numbered (R1–R5 → 079–083), names matched to the code (`families`, `family_id`, `assignee_id`, `source`), "Depends on" pointed at real specs, check-ins translated (spec 076), no `menu` feature key, Later and Skip behind a ⋮ on the check-in row.
- 2026-11-30 · Built.
  - **Database:** a migration adds the three `families` columns and the functions `join_founders_circle`, `founders_places_left`, `dismiss_founders_invite`, `leave_founders_circle` and `founders_cap`. The columns change only through these functions, and AI assistants can't call any of them.
  - **Security review:**
    - Places taken are counted from their own record, `founders_places`, which has no link to `families`. A household that is deleted, or whose owner deletes their account, keeps its place taken (FR-002).
    - The database refuses a join before the household's 7th day (`founders_not_yet`), so a script can't fill the circle with new households.
  - **App:** the invite sheet opens from the root, and Settings › Family gets a Founders' circle section. Both have strings in en, fr and es, and send the 5 events.
  - **Design system:** new `chat`, `gift` and `sun` icons; `IconTile` gains `round` and `iconColor`; `BottomSheet` gains `titleSize="display"` and `eyebrow`.
  - **Deviations:**
    - The Settings row isn't drawn. Its copy is in `design/ui/OC-SettingsFamily.md`.
    - The Leave dialog shows a warning icon.
    - A join failure shows as a warn toast while the sheet stays open.
    - Closing the sheet with the scrim or a swipe counts as "Not now".
    - The invite waits while the travel sheet (071) is open.
    - Expiring open check-ins on leave (FR-008) comes with 082, which owns check-ins.
    - SC-001 is tested as 11 joins racing for the last 10 places, because the cap counts every household in the database.
- 2026-12-01 · Spec 088 (build plan Q7): the onboarding Plan step joins the circle through `choose_plan`, on the family's first day (no 7-day wait), for the owner while onboarding. The lock, the cap and the insert moved to a shared helper (`_take_founders_place`), so `join_founders_circle` keeps its 7-day rule and its behaviour. "1 month free" there counts as one "Not now".
- 2026-12-31 · Gabriel: one "Not now" is enough (was two), and the family can still join from Menu › Plan (FR-010). A family that picked "1 month free" in onboarding (one "Not now") isn't invited again either. Review accounts (093) are never invited: their family is put back as new every night. `founders_invite_shown` gains `source`. No migration.
