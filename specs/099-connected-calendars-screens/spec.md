# 099 — Connected calendars screens and "Add to calendar"

**Status**: Built · **Depends on**: 097, 098, 029 (Menu and settings pages), 042 (event page and its actions), 050 (top bar), 065 (sheets on larger screens), 076 (languages), 096 ("Plans" naming)

Screens for creating and managing outgoing calendars, and an "Add to calendar" action on each Plan. Layout, copy and states are in `design/ui/connected-calendars-ui.md` (binding). Free for everyone: no paywall.

## Functional requirements

- **FR-001** Add a temporary **Connected calendars** entry to the Menu. The Menu and settings are being redesigned soon: keep this self-contained (own route and components), easy to move, and don't restructure other settings.
- **FR-002** The Connected calendars screen lists the member's outgoing calendars (name, who's included in short form, "Copy link"), plus a **New calendar** button. Empty state per the UI doc.
- **FR-003** Create flow, 4 steps: Name → Who's included → Options → Add to…. Back and close work at each step; nothing is saved until step 3 is confirmed.
- **FR-004** Who's included: a tick for each family member, Everyone and Other; preset chips "My plans" (me only), "Whole family" (everyone ticked), "Kids" (members marked as children, if that exists; else hide the chip). Default: me + Everyone. At least one tick is required.
- **FR-005** Options: three switches with the exact copy in the UI doc: private plans (on), surprises/secret plans (off), notes (on). A sources choice ("Added in Cocon", "Added by an assistant", both on) sits under "More options", collapsed.
- **FR-006** Add to…: tabs Google / Outlook / Apple / Other, defaulting to the user's most likely one (Apple on iOS, else Google):
  - Google: "Copy link", then a button opening `https://calendar.google.com/calendar/r/settings/addbyurl`, plus 3 steps
  - Outlook: "Copy link", then a button opening Outlook.com's calendar, plus steps for "Add calendar → Subscribe from web"
  - Apple: an "Add to Apple Calendar" button using the `webcal://` link
  - Other: "Copy link" plus generic steps
- **FR-007** The plain token is shown only right after creation or reset (from 097). Later, "Copy link" needs the link again: store it encrypted for the owner, or re-show it via a secure RPC. Pick the simplest safe option and explain it in the plan.
- **FR-008** Manage screen for one calendar: edit name, who's included and options; Copy link; Add to… (same tabs); Reset link (confirmation); Delete calendar (confirmation). Changes save immediately with a toast.
- **FR-009** Show under every link: "Google and Outlook update subscribed calendars every few hours, not instantly."
- **FR-010** Plan detail screen: an **Add to calendar** action that downloads the single-Plan `.ics` (098 FR-013). On iPhone it opens straight into Calendar.
- **FR-011** All copy in plain language and the app's languages; use "Plans", never "events". Existing Honey & Olive components only.

## Success criteria

- **SC-001** A non-technical family member creates a calendar and adds it to Google in under 2 minutes, without help.
- **SC-002** Each switch changes the feed on the next fetch.
- **SC-003** After Reset link, the old link stops working and the screen shows the new one.
- **SC-004** "Add to calendar" opens the Plan in the phone's or computer's calendar app with the link back to Cocon.

## Tracking (PostHog)

| Event | When | Properties |
| --- | --- | --- |
| `outgoing_calendar_created` | step 3 confirmed | `people_count`, `includes_everyone`, `include_own_private`, `include_secret`, `include_notes` |
| `outgoing_calendar_link_copied` | Copy link / provider button | `provider` (google / outlook / apple / other) |
| `outgoing_calendar_updated` | any setting changed | `field` |
| `outgoing_calendar_link_reset` | reset confirmed | — |
| `outgoing_calendar_deleted` | delete confirmed | — |
| `plan_add_to_calendar_tapped` | action tapped | `platform` |

## Warnings and errors

- No people ticked → disable Next; helper "Pick at least one person."
- Turning on surprises → inline warning (UI doc copy).
- Copy fails → toast "Couldn't copy. Press and hold the link to copy it."
- Network error on save → toast "Couldn't save. Check your connection and try again."

## Needs your attention

- "Kids" chip: shown only if the app already knows which members are children.
- Provider tab default: Apple on iOS, else Google.

## Changelog

- 2026-12-13: first version.
- 2026-12-13: numbered 097–099 from the calendar outbound handoff (cocon-calendar-outbound-handoff-20261213); Depends on linked to existing specs.
- 2026-12-13: built. Menu › Settings › "Connected calendars" (after Calendar) opens the list (`/settings/connected-calendars`); "New calendar" is the 4-step flow (`/new`, full screen, a centred card from 600); a row opens Manage (`/[id]`). All from existing `@cocon/ui` components, in `apps/app/components/connected-calendars/` so the Menu redesign can move them. FR-007: "Copy link" reads the token through owner-only RLS (build plan Q4, built in 097), so no new RPC. The feed host comes from the environment (`cal.` on prod, `cal-staging.` on staging, the local MCP server in dev), so there's no new setting. "Add to calendar" is in the Plan page's ⋯ menu: a five-minute ticket, then `{feed host}/p/{ticket}.ics`. Deviations: "Kids" is hidden (no child flag; 032-later L227); `plan_add_to_calendar_tapped` is `event_add_to_calendar_tapped` (Q11); `outgoing_calendar_link_copied` also says which `screen` (the list row's Copy link has no provider tab, so it sends `other`); the ticks match each Plan's own people, so Me and Everyone are separate ticks (Q8); step 4 has Done and ✕ only (Q12); the steps aren't in the URL; no action on a surprise's cover (L228). In Manage, a change that would leave nobody ticked isn't saved and says "Pick at least one person."; the name is the title, tapped to edit, and saves when the field is left. Steps 2–3 have a Back link under Next. Small copy additions the UI doc doesn't name: "Copied ✓" on the link's button (as on share sheets), "Who added them" / "Hide" on More options, "Keep at least one on." for the sources, "Creating…", the loading and load-failed states, and "Couldn't open it. Copy the link instead." when Google or Outlook won't open; Outlook's step 2 reads "Open Outlook, then Add calendar → Subscribe from web" above its button. "Add to Apple Calendar" counts as `outgoing_calendar_link_copied` with `provider: apple` (the spec's "provider button"). `event_add_to_calendar_tapped.platform` is `ios` or `web`, like the app's other events (the app ships on iPhone and the web only).
