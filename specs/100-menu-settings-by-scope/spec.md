# 100 — Menu and settings grouped by who they affect

**Status**: Ready to build · **Depends on**: 029 (Menu and settings pages), 025 (AI assistants), 027 (cooking defaults), 033 (members, my color), 036 (Menu tab), 046 + 059 (notifications, quiet hours), 050 (top bar), 051 (units per person), 063 (tiers), 071 (time zones), 076 (languages), 080 (Founders' circle), 099 (Connected calendars)

The Menu and its settings are regrouped by who a change affects ("Just for you" / "Whole family") instead of one page per app. Mostly front-end on existing data; one small column for quiet hours. Layout, copy and states: `design/ui/OC-MenuSettings.md` (binding) and the sources it lists. iPhone and medium widths; the split view at 960+ is spec 101, the Plan page 102, Help & feedback 103 (their Menu rows land here and point to today's routes until those ship).

## Functional requirements

- **FR-001 Menu.** `/menu` per the UI doc: profile card → Your account, Apps (the existing tiles, 3 columns), Just for you (Notifications, Language & display, AI assistants, Connected calendars), Whole family (Family, Times of day, Kitchen & shopping), Our Cocon (Plan, Help & feedback, Recently deleted), Admin (admins only), footer with version. Each row's detail line as in the UI doc.
- **FR-002 Scope tag.** A `ScopeTag` component (`packages/ui`, `add-component` skill): `scope="you" | "family"`, under the title of every settings page in the UI doc. Screen readers read it as part of the heading ("Notifications, just for you").
- **FR-003 Your account** (`/settings/account`, new): your name (existing rename), your colour (existing swatches, moved from Family), Sign out, Delete my account, Delete family (owner only). Logic and dialogs are the existing ones from `FamilySettings`, moved, not rewritten.
- **FR-004 Family** (`/settings/family`, same route): Family name first (owner edits, others read), then the existing members, invite and "Add without app". The account section, my colour and the Founders' circle row leave this page (FR-003; Founders' circle goes to Plan in 102, and stays here until 102 ships).
- **FR-005 Times of day** (`/settings/times`, new): the five slots and their existing sheet, owner-only as today, with the lock note.
- **FR-006 Kitchen & shopping** (`/settings/kitchen`, new): where you shop + example + round up (the existing `GrocerySettings` controls), kitchen scale, thermometer, keep screen on (the existing family cooking defaults). The Groceries tab's settings sheet stays.
- **FR-007 Language & display** (`/settings/display`, new): Language row (pushes the existing `/settings/language`), Units (the member's own, spec 051), Time zone (FR-008), Time format, Week starts on, Opens on, Show birthdays, Fade past days (the existing per-member calendar settings).
- **FR-008 Time zone is per person in Settings.** The row shows the zone the member's times follow (`own ?? family`, `useTimeZone`). Its sheet offers "This phone’s time zone ({city})" → `set_away_time_zone(zone, zone)` (spec 071 "Keep my times") and, when the member has their own, "The family’s time zone ({city})" → clears it (071 FR-005). "Family time zone" is no longer a settings row: the family's zone still exists underneath (quiet hours, the MCP server's "today", slot hours in the .ics feed) and still moves through 071's travel drawer ("Keep everyone’s time") and FR-009. The travel drawer is unchanged.
- **FR-009 Notifications** (`/settings/notifications`, same route) per the UI doc: Timers, Plans (existing), To-dos as one switch (the existing `todo_on`, new label and hint), Quiet hours as a "Pause at night" switch plus the existing hours row.
- **FR-010 Quiet hours switch.** New column `member_calendar_settings.quiet_enabled boolean not null default true` (`add-table` skill: migration, RLS unchanged, tests, types). Off: the notifier holds nothing for that member (`family_quiet_hours()` returns null hours for them; the scheduler treats null as no quiet hours). Plan reminders and timers stay outside quiet hours, as today.
- **FR-011 Connect Claude through the directory.** In the AI assistants Connect sheet, Claude's steps become the three in the UI doc, with an "Open Claude’s directory" button opening `https://claude.ai/directory/our-cocon` in the browser and no address field; `checkStep` for Claude = 2. ChatGPT, Gemini and other assistants unchanged. Update the website's support page (`apps/site/src/pages/support.html`, Claude block) to the same steps.
- **FR-012 Connected calendars.** Its Menu row moves to Just for you (detail "{n} calendars" / "None yet"); its pages get the scope tag. Nothing else changes (spec 099).
- **FR-013 Remove the per-app pages.** Delete `/settings/calendar`, `/settings/recipes`, `/settings/groceries` and their screens (`CalendarSettings`, `RecipesSettings`, the `GroceriesSettingsPage` wrapper; keep `GrocerySettings` for the Groceries tab sheet), their `Stack.Screen` entries and `lib/apps.ts` paths, and their tests (moved controls keep their tests on the new pages). No redirects: nothing outside the app links to them (checked: notifier, emails, Edge Functions, site). Update `design/flows.md`, and mark `OC-CalSettings`, `OC-SettingsRecipes`, `OC-SettingsGroceries`, `OC-Menu` as retired in `design/README.md` (files stay for history).
- **FR-014 Medium (600–959).** The Menu and every settings page: single column, the screen's full width (UI doc › Medium; the 600 cap was dropped in 103 by Gabriel).
- **FR-015 Copy and languages.** All new and changed copy in `strings/en.ts`, `fr.ts`, `es.ts` (the `translate` skill); strings for removed pages deleted from all three.

## Success criteria

- **SC-001** Every setting that existed before is reachable from the new Menu, on the page the UI doc names (a test lists each control's new route).
- **SC-002** A non-owner sees Family name, Times of day and Delete family as read-only or hidden; an owner can change them.
- **SC-003** Units, time format and time zone changed by one member don't change another member's app.
- **SC-004** With "Pause at night" off, a to-do nudge due at 23:00 is sent at 23:00 (scheduler unit test); with it on, as today.
- **SC-005** Claude's Connect sheet opens the directory link; checking the connection after adding it there reports Connected.
- **SC-006** The removed routes are gone from `_layout.tsx`, `lib/apps.ts` and `design/flows.md`; no file imports their screens.

## Tracking (PostHog)

| Event | When | Properties |
| --- | --- | --- |
| `menu_row_opened` (new) | a settings row on the Menu | `row` (account, notifications, display, ai, calendars, family, times, kitchen, plan, help, deleted), `scope` (you, family, other) |
| `notification_settings_changed` (existing) | any Notifications change | add `quiet_enabled` |
| `time_zone_set` (new) | a choice in the time zone sheet | `choice` (phone, family) |

## Warnings and errors

- Any save failure: the existing toast "Couldn't save. Try again." and the control goes back.
- The time zone sheet when the phone's zone is the one already used: the option shows ticked; nothing to save.
- Language & display on web: the time zone row shows the browser's zone in the sheet's first option.

## Decisions

- Units stay each person's (spec 051), on Language & display. *(default accepted)*
- "Keep screen on while cooking" stays a family cooking default, on Kitchen & shopping. *(default accepted)*
- App tiles stay the app's (Calendar, To-dos, Recipes, Groceries, Timers); Lists gets a tile when it ships. *(default accepted)*
- Notifications follows the mockup; the separate "Nudge me until it's done" switch is dropped (one To-dos switch keeps today's nudges). The "Pause at night" switch is new (FR-010). *(changed by Gabriel)*
- AI assistants and Connected calendars pages unchanged except the scope tag; Claude now connects from claude.ai/directory/our-cocon (FR-011). *(changed by Gabriel)*
- Time zone is a per-person setting (FR-008); the family name moves to the Family page, which becomes the family's general settings (FR-004). *(changed by Gabriel)*
- Your account gets Delete family (owner only); no sign-in row. *(default accepted)*
- Founders' circle row moves to Plan (102). *(default accepted)*
- Admin rows in their own group, admins only. *(default accepted)*
- Old per-app pages are removed, not redirected (FR-013). *(changed by Gabriel: "do what's best")*
- Making the family time zone disappear entirely (dates stored per person) is out of scope: it changes how plans, slots, quiet hours and the MCP server read time. A separate spec if wanted.

## Changelog

- 2026-12-13: First version, from the cocon-menu-settings handoff.
- 2026-12-13: Built. The Menu groups settings by who they change (profile card, Apps 3 across, Just for you, Whole family, Our Cocon, Admin) with a Privacy · Terms · version footer; new pages Your account, Language & display (with the per-person time zone sheet, FR-008), Times of day and Kitchen & shopping; Family keeps the family name, members and (until 102) the Founders' circle; Notifications gets Plans, one To-dos switch and "Pause at night" (`member_calendar_settings.quiet_enabled`, honoured by `family_quiet_hours()` and the notifier); every settings page shows its scope tag; Claude connects from its directory; `/settings/calendar`, `/settings/recipes` and `/settings/groceries` are removed. Events: `menu_row_opened` replaces `settings_row_opened`, new `time_zone_set`, `notification_settings_changed.setting` gains `quiet_enabled`, `calendar_settings_changed` drops `home_time_zone`. Deviations: Help & feedback opens ourcocon.com/support in the browser until 103; the footer shows the version without the build number (032-later L229); Kitchen & shopping has no divider between the store example and "Round up" (no border-width token for screens); with no family time zone yet, the owner's "This phone's time zone" sets the family's (spec 029 FR-010).
- 2026-12-14 (with 103, Gabriel's call): the Menu and settings pages drop their width cap (600, and Plan's 760 beside the pane) and use the screen's or the panel's full width; panels 880+ wide still flow into 2 columns.
