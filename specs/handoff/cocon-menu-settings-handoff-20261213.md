# Hand-off: Menu and settings by who they affect

`cocon-menu-settings-handoff-20261213` · branch `handoff/cocon-menu-settings-handoff-20261213` · design canvas "Our Cocon — Menu & settings" (claude.ai artifact)

The Menu stops having one settings page per app. Settings are grouped by who a change affects: **Just for you** (Notifications, Language & display, AI assistants, Connected calendars, Your account) and **Whole family** (Family, Times of day, Kitchen & shopping), plus Plan (now with the subscription on it) and a new Help & feedback page. Larger screens get a split view.

## What's inside

| File | What it is |
| --- | --- |
| `specs/100-menu-settings-by-scope/spec.md` | New Menu, new pages, moved settings, quiet hours switch, Claude through the directory, old pages removed |
| `specs/101-menu-split-view/spec.md` | Rail + Menu pane + page at 960+ |
| `specs/102-plan-page/spec.md` | Plan page = status + price + Subscribe / Manage (paywall merged in) |
| `specs/103-help-and-feedback/spec.md` | Help & feedback, in-app "Write to us" through the `contact` function, Rate on the App Store |
| `design/ui/OC-MenuSettings.md` | Binding layout, copy and states for all four |
| `design/screens/OC-MenuV2*.dc.html`, `OC-Settings{Account,NotifV2,Display,FamilyV2,Times,Kitchen}.dc.html`, `OC-ConnectClaude.dc.html` | Spec 100 |
| `design/screens/OC-MenuSplit*.dc.html` | Spec 101 |
| `design/screens/OC-Plan*.dc.html` | Spec 102 |
| `design/screens/OC-Help*.dc.html` | Spec 103 |

`specs/README.md` (build order rows 98–101 and changelog) and `design/flows.md` (Menu routes) are updated. `OC-Menu.dc.html` and the other existing sources were not overwritten: the new ones carry `V2` or new names.

## Why four specs

Each ships alone as one reviewable PR, in build order: 100 is the restructure everything else hangs on (mostly front-end, plus one column); 101 is layout only; 102 changes the purchase flow (StoreKit, the paywall's callers); 103 adds a server path to an Edge Function. Merging 102 or 103 into 100 would make one PR touch payments and a public endpoint together with every settings page.

## Design system check

- Existing, unchanged: ListRow, AppTile, Avatar, ColorSwatch, Button, IconTile, Dialog, BottomSheet, NavRail, Callout, the toasts, Connected calendars screens, AI assistants page body, invite and member flows.
- Existing, changed: Menu layout (groups and rows), Notifications (one To-dos switch, quiet hours switch), the Connect sheet's Claude steps, Plan page (price card added).
- New: `ScopeTag` (100), the Menu split layout (101), the price card (102, composed from Card + Button), Help & feedback and Write to us pages (103).
- Drift found and settled (code wins unless Gabriel changed it): units are per person (051) → Language & display; "Keep screen on" is a family default → Kitchen & shopping; tiles keep the app's names (Calendar, not Plans) and no Lists tile yet; Family name is the existing `familyName` copy; the time zone is per person in Settings (071 mechanics underneath).
- Name clashes: none. New routes `/settings/account`, `/settings/display`, `/settings/times`, `/settings/kitchen`, `/settings/help`, `/settings/help/write`; new column `member_calendar_settings.quiet_enabled`; new events `menu_row_opened`, `time_zone_set`, `plan_manage_opened`, `help_opened`, `help_message_sent`, `help_link_opened`: none exist today.

## Decisions (confirmed with Gabriel, 2026-12-13)

| # | Decision | |
| --- | --- | --- |
| 1 | Units on Language & display (each person's) | default accepted |
| 2 | Keep screen on: family default, Kitchen & shopping | default accepted |
| 3 | App's own tiles; Lists when it ships | default accepted |
| 4 | Notifications as the mockup; no separate "Nudge me" switch | changed by Gabriel |
| 5 | AI assistants and Connected calendars unchanged; Claude connects from claude.ai/directory/our-cocon | changed by Gabriel |
| 6–7 | Time zone per person in Settings; family name on the Family page, which becomes the family's general settings | changed by Gabriel |
| 8 | Delete family (owner) on Your account; no sign-in row | default accepted |
| 9 | Founders' circle on Plan | default accepted |
| 10 | Admin group, admins only | default accepted |
| 11 | Old per-app pages removed, no redirects | changed by Gabriel |
| 12 | Split view opens on the last page, else Your account | changed by Gabriel |
| 13 | One Plan page; blocked writes open it as a sheet | default accepted |
| 14–16 | Write to us in-app via `contact`, no screenshot, three topics | default accepted |
| 17 | Rate Our Cocon → App Store id6829111831 | changed by Gabriel |

## For Gabriel

- Add `EXPO_PUBLIC_APP_STORE_URL=https://apps.apple.com/us/app/our-cocon/id6829111831` to the EAS `production` environment (spec 103 FR-006). Claude Code will tell you when.

## Claude Code prompt

```
Build the Menu & settings hand-off: specs 100–103 (see specs/handoff/cocon-menu-settings-handoff-20261213.md).
Decisions in the specs are already confirmed; don't reopen them.

1. Read the hand-off note, the specs and design/ui/OC-MenuSettings.md.
2. Plan in plan mode against the code as it is now:
   - one PR per spec in build order (or say why you'd group/split differently), what each touches, what it depends on;
   - any new question, conflict, duplicate or unclear point against existing code, tables, routes or components, marked [NEEDS CLARIFICATION] with your proposed default;
   - write the plan to specs/BUILD-PLAN-menu-settings.md with a PR checklist.
   Stop and wait for my answers and approval. No code before I accept.
3. Once I accept, update the plan with my answers, then build one PR at a time, in order:
   a. branch from main (or from the previous PR's branch if it depends on unmerged work; say so in the PR);
   b. build with /build-spec <number>, run tests and lint;
   c. push, open the PR with a summary, the spec number and what I should check, and keep fixing until CI is green;
   d. tick it off in the build plan with the PR link and any decisions made;
   e. /compact before the next PR, then carry on from the build plan. If you can't run /compact yourself, stop, tell me the next PR, and I'll run it and say "continue".
4. Stop and ask if a PR needs a decision the plan didn't cover. Don't merge anything.
```
