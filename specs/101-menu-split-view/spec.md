# 101 — Menu split view on larger screens

**Status**: Ready to build · **Depends on**: 100, 063 (tiers), 064 (nav rail), 065 (sheets on larger screens)

From 960 wide (expanded tier), Menu and its settings show side by side: nav rail · Menu pane · the selected page. Layout only: same pages, components and data as 100. Binding: `design/ui/OC-MenuSettings.md` › Split view; sources `OC-MenuSplit.dc.html`, `OC-MenuSplit-Plan.dc.html`.

## Functional requirements

- **FR-001** At ≥ 960, `/menu` and every `/settings/*` page render as one split layout: the Menu pane (360, scrolls on its own) and the page in a rounded panel beside it. Below 960, today's push navigation (100).
- **FR-002** The pane uses the same groups and rows as the compact Menu, without detail lines; counts trail AI assistants, Family and Recently deleted; app tiles shrink to To-dos and Timers (the others are on the rail).
- **FR-003** Tapping a row replaces the page panel (no push, no back link, URL updates to the page's route so links and reloads land on the same page). The selected row is highlighted and `aria-current="page"`.
- **FR-004** Opening `/menu` at ≥ 960 shows the last settings page opened on this device (stored locally), else Your account.
- **FR-005** Pages that push a sub-page (Language from Language & display, a connected calendar's Manage, Recently deleted's item sheet) open inside the panel with their own back link to the page, not to Menu. Full-screen modals (New calendar, Write to us) and sheets keep 065's presentation.
- **FR-006** Page panels 880+ wide flow their groups into 2 columns, top to bottom then the next column; the Plan page caps at 760 with status and price side by side.
- **FR-007** Resize and rotation switch layouts live, keeping the current page.

## Success criteria

- **SC-001** At 1180 × 820 and 1366 × 1024, every settings page opens in the panel with the right row selected.
- **SC-002** Rotating an iPad from 1180 to 820 keeps the same page, now pushed with "Back to Menu".
- **SC-003** Reloading `/settings/kitchen` on a laptop shows the split view with Kitchen & shopping selected.

## Tracking (PostHog)

| Event | When | Properties |
| --- | --- | --- |
| `menu_row_opened` (from 100) | a pane row | add `layout` (split, stack) |

## Warnings and errors

- A remembered page the member can no longer open (admin rights removed): fall back to Your account.

## Decisions

- Opens on the last page opened on this device, else Your account. *(changed by Gabriel)*
- No new components beyond the pane layout; rows reuse ListRow. *(default accepted)*

## Changelog

- 2026-12-13: First version, from the cocon-menu-settings handoff.
