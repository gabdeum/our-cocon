# Feature Specification: Calendar — month view

**Feature Branch**: `037-calendar-month` · **Status**: Built · **Depends on**: 035, 036
**Input**: A continuously scrolling month grid that shows who and what on each day.
**Design**: canvas `OC-CalMonth`, `OC-CalMonthSheet` (day sheet open); components CalendarHeader, MonthGrid, EventChip, EventBar, BottomSheet, SlotBand event row, Toast (hint), IconButton (floating add).

## User Scenarios & Testing

### User Story 1 — Read the month at a glance (P1)
**Given** October, **Then** each day shows up to two chips in the member's color with initials and a short title ("J Baby swim"), "+N" for more, and multi-day events as one pill across the days.

### User Story 2 — Scroll through months (P1)
**Given** the grid, **When** Gabriel scrolls down, **Then** weeks scroll continuously into November with the weekday row fixed at the top, and the header title changes to "Nov. 2026" once November fills the grid.

### User Story 3 — Drill into a day (P1)
**Given** a day cell, **When** tapped anywhere (date, chips or a multi-day bar), **Then** a sheet slides up from the bottom with that day: title "Sunday, October 25", "3 events", one row per event (as in the day view) and the round olive add button. Tapping a row opens the event (spec 042); the add button opens Add event for that day (spec 041). Long-press on a cell still opens Add event for that day.

## Requirements

- **FR-001**: One vertical scroll of week rows (virtualised), loading ±6 months around the visible range; opens with the current month's first week at the top and today visible. "Today" scrolls so today's week is the second row (spec 053 FR-008). The S M T W T F S row is sticky.
- **FR-002**: Day cells are a fixed 120 px tall, padding 3 3 4, gap 2. The date is 11/800 in an 18 px row; the 1st of each month shows an 18 px ink pill "Nov 1" (olive when it's today). Today: 18 px olive circle on the date and a 2.5 px olive inset outline. Past days use `surface-page` and muted dates (setting in spec 029).
- **FR-003**: Chips: member color (two-member events split 50/50; Everyone coral; Others light with a `line-handle` outline), 15 px tall, radius 4, 10/800, 3 px padding both sides, text clipped at the padding with no ellipsis. Text: the title alone under 430 px wide; "{initials} {title}" from 430 px up. Order: multi-day first, then by slot. Up to five rows per day, or four and "+N" (10/900) when there are more.
- **FR-004**: Multi-day events are one EventBar per week row drawn over the grid (z above cells) from the first to the last day in that row, so the title runs the full width; the continuation in the next row reads "{title} (cont.)". Bars look like chips (15 px, 10/800, padding 0 3, radius 4, initials only from 430 px), 23 px from the top of the row. The days underneath keep that row empty. A bar in the fifth row is drawn only over days that show five rows; on a day with "+N" it counts in the "+N".
- **FR-005**: Header title follows the month that fills the grid (the Wednesday of the second visible row).
- **FR-006**: First visit only: sage hint card above the grid, left of the floating add button: "Tap a day to see details. Each color is a family member." with "Got it".
- **FR-007**: Floating olive add button (60 px, "Add event") opens Add event for today.
- **FR-008 Tap a day**: the whole cell is one target (`button`, label "{Month} {d}: {title} ({people}), …", e.g. "October 25: Baby swim (James)", or ": nothing planned"); chips and multi-day bars aren't tappable on their own (bars let the tap through to the cell under them). A tap opens the **day sheet**; long-press (500 ms) opens Add event for that day. The month view no longer opens the Day view directly.
- **FR-009 Day sheet** (BottomSheet, `role="dialog"`, over the tab bar with a 38% ink scrim): handle; title "{Weekday}, {Month} {d}" 22/900 + count "{n} events" / "1 event" / "Nothing planned" 14/700 muted; round close button (44, soft). Rows like the day view's event row (stripe, 36 px avatar, title 17/800, time line 14/700: slot name, start time, "All day", or "All day · day 2 of 4"), ordered all-day/multi-day first then by time; each opens the event. Empty: "Nothing planned yet." The round olive add button (60, "Add event on {day}") sits bottom-right inside the sheet and opens Add event pre-filled with that day. Max height 640 px, list scrolls; closes on scrim tap, close button, swipe down or Escape. Private events of others read "Busy" (spec 043); hidden members (filter) are left out.

## Tracking (PostHog)
| Event | Properties |
| --- | --- |
| `calendar_day_sheet_opened` | events (count) |
| `calendar_day_opened` | from_view (Week since 038; Month no longer sends it) |
| `calendar_first_hint_dismissed` | — |

## Warnings and errors
Empty month: no special state; the grid shows empty days. Copy for the hint is in `design/ui/OC-CalMonth.md`.

## Needs your attention
None.

## Changelog
- 2026-10-25: Ready. Written from the calendar brief and the reviewed canvas (page "Our Cocon · Calendar"). Renumbered on 2026-10-26: Home and Settings for all modules are 028 and 029.
- 2026-10-27: Built. Month grid (MonthGrid, EventChip, EventBar ported to packages/ui; Toast with its hint variant; IconButton `fab`; `FloatingAdd`), `layoutSpans` in @cocon/calendar for stacked multi-day bars, events loaded for the visible quarter ±6 months and refetched live. Deviations: the weekday row is drawn fixed above the list instead of CSS sticky (same look); two-color chips are two flat halves, not a gradient; the hint is remembered per member on this device (032-later L94); new shadow tokens `shadow-lift` (add button and hint; the hint's 0.2 shadow uses the button's 0.25) and `shadow-sticky`; the grid scrolls 5 years either side of today. Leaving Month for another view opens it on the month in view (today in the current month). Long-press, + and bars link to routes 041 and 042 build (L91, L92).
- 2026-10-28 (041): tapping an event chip in a day opens that event (`MonthGrid` `onChipPress`, `EventChip` `onPress`); the rest of the cell still opens the day, as Gabriel asked. The event page comes with 042.
- 2026-10-29: The 1st of each month is a dark beige banner (`line-handle`, ink text) across the top of its cell, clipped with no "…", so a new month always stands out (replaces the "Nov 1" pill).
- 2026-11-02: Gabriel's direction: tapping a day opens a day sheet (events + add button) instead of the Day view; chips and bars are no longer separate tap targets (too fiddly); long-press still adds. Week and Day views unchanged. Built: `MonthGrid` cells are buttons (`aria-haspopup="dialog"`) with no `onChipPress`/`onBarPress`; month bars draw only (`EventBar` without `onPress` lets taps through); `DaySheet` (BottomSheet with the day view's `DayEventRow`, built by `layoutDaySheet`) and BottomSheet's new `floating` slot for the round add button. Opening an event or Add closes the sheet first. Event `calendar_day_sheet_opened`; Month no longer sends `calendar_day_opened`. Deviations: the sheet keeps BottomSheet's look (title 24/900, lead 15/600, radius 32, bottom padding 28) rather than the screen's 22/900, 14/700, 28 and 34; rows also show the day view's place, "takes" and "Now" lines.
- 2026-11-04: Denser month (screen OC-CalMonth from the canvas): cells 120 px (padding 3 3 4, gap 2), date 11/800 in an 18 px row (today an 18 px olive circle, the 1st an 18 px ink pill instead of the beige banner); chips and bars 15 px, 10/800, padding 0 3, radius 4, bars 23 px from the top; up to five rows per day, or four and "+N" (10/900). Under 430 px wide, chips and bars show the title only (`INITIALS_MIN_WIDTH`). The cell's label names each event's people ("Baby swim (James)"). Bars inset 3 px to line up with the chips; a fifth-row bar is split around days that show "+N".
- 2026-11-12 (spec 053): "Today" puts today's week on the second row instead of the 1st of the month at the top (053 FR-008). OC-CalMonth.md updated.
- 2026-11-26 (Gabriel's feedback): Travel events have their own color (`event-travel`, whoever goes) and a plane before the title, in the month, week and day views, the day sheet and Agenda (not Home's card, whose dots say who is busy). Back-to-back trips for the same people (one ends the day the next starts) share a row and meet at the middle of that day (`travelJoins`, `spanLanes`, `EventBar` `halfStart`/`halfEnd`); in the day view they're one All day row split in the middle. Busy and surprise covers keep the people's colors. New token and icon: `Theme.swift` changes with `pnpm theme`, so this needs a new iOS build.
- 2026-12-26 (Gabriel's direction): the day sheet (Month and Week) and the panel from 600 (spec 070) show the day in Home's card: the beige block of trips, birthdays and several-day plans, then plans and to-dos in one list with Home's rows. One layout for both (`lib/day-plans.ts`: `layoutDayPlans`, used by Home too, and `layoutDaySheet`); `HomeCardSurface` and `ReminderRow`'s `future` are new in packages/ui. As on Home, rows say who a plan is for, not its place or who a surprise is hidden from (both on the plan's page). The panel is one card at every width (it was two columns at medium). No new events; `calendar_day_sheet_opened` still counts every plan.
- 2026-12-29 (Gabriel's direction): the day sheet and the panel from 600 lose Home's white card: the block and the rows sit straight on the sheet (or page). Home keeps its card, which separates the plans from the rest. `HomeCardSurface` is gone from packages/ui. No new events.
