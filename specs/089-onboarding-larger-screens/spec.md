# Feature Specification: 089 — Onboarding on larger screens

**Status**: Draft · **Depends on**: 084–088; 063 (responsive foundation: width tiers compact < 600, medium 600–959, expanded ≥ 960)
**Input**: The same onboarding on iPad and laptop windows. Layout only: no change to content, copy, data or logic.
**Design**: `design/ui/OC-Onboarding.md` § Larger screens; screens `OC-Onboarding-Wide-*.dc.html` (expanded) and `OC-Onboarding-Medium-JoinCode.dc.html` (medium example).

## User Scenarios & Testing

### User Story 1 — Set up on a laptop (P1)
**Given** a 1280 px browser window, **When** Gabriel creates a Cocon, **Then** each step shows the step panel on the left (named steps with ticks) and the step on the right, and the settings groups sit side by side.

### User Story 2 — iPad portrait or split view (P1)
**Given** a 768 px window, **Then** each step shows the phone layout in a centred column up to 560 px wide.

### User Story 3 — Resize mid-step (P2)
**Given** Léa is on About you in a wide window, **When** she narrows it under 960 px, **Then** the layout switches tier and nothing she typed or picked is lost.

## Requirements

- **FR-001**: The tier comes from the window width (the existing responsive hook), never the device type.
- **FR-002 Compact (< 600)**: the phone screens exactly.
- **FR-003 Medium (600–959)**: the phone layout in a centred column, max 560 px, top padding 64, side padding 40, titles 32 px. Main button stays pinned at the bottom of the column.
- **FR-004 Expanded (≥ 960)**: two panels.
  - Left panel 380 px wide, `surface-soft`, padding 40 × 36: wordmark, path title ("Set up your Cocon" / "Join the {family} Cocon") and lead, the ordered list of the path's steps (done: 32 px olive disc with a white tick; current: honey disc with the number, label 17/900 ink, `aria-current="step"`; upcoming: white disc with the number, label 16/700 `ink-muted`), the language button pinned at the bottom. It replaces the progress bar and the "Step N of M" overline stays.
  - Right panel: padding 40 × 56; the step in a column centred, max width per step: 560–620 (forms), 640 (Assistant, Invite, Join), 720–760 (Settings, Name your Cocon, Plan).
  - Two-column groups: Settings ("Just for you" | "For the whole family" or "Shared by…"), Name your Cocon (field | preview), Plan (timeline in a row of three; the two choices side by side), Assistant (three cards in a row), Invite (QR | code), colours (8 in a row).
  - Buttons sit under the content, left-aligned, main button min width 240, secondary text button beside it.
  - Welcome: no step panel; a picture panel (`surface-soft`, radius 28) on the left half, title 40 px and both buttons on the right. You're in: no step panel, centred column max 620, title 40 px.
- **FR-005**: The right panel scrolls when content is taller than the window; the left panel stays put.
- **FR-006**: No new components: reuse the onboarding step components with a layout prop or container query.

## Success Criteria
- **SC-001**: Visual check at 390, 768, 1024 and 1366 px wide for every step (screenshot tests if the repo has them).
- **SC-002**: Resizing across tiers on any step keeps the entered values (test).

## Tracking (PostHog)
Add `layout_tier` (compact, medium, expanded) to every `onboarding_*` event from 084–088. No new events.

## Warnings and errors
Same as 084–088.

## Needs your attention
- I drew one medium-tier screen (Join). The others follow FR-003; say if you want them all drawn.
- If the responsive foundations spec isn't built yet, build it first or fold its width hook into this spec.

## Changelog
- 2026-11-30: First draft from the "iPad & laptop" page of the onboarding canvas.
- 2026-11-30: Filed as 089 from cocon-onboarding-handoff-20261130 (placeholders O1–O6 → 084–089); Depends on points at the repo's specs.
- 2026-12-01: Built. `OnboardingFrame` has three layouts by window tier: the phone frame; from 600 the same in a centred 560 column (title 32); from 960 the step panel (wordmark, path title and lead, steps with ticks, language button) beside the step, buttons under the content. Two-column groups on Settings, Name your Cocon, Plan (`Timeline row`), Assistant, Invite (`InviteCard wide`); Welcome's picture panel (`WelcomeHero tall` at 104 avatars) and You're in centred at 620. Deviations (Gabriel, 2026-12-01): the step's column is the same width on every step (760, `layout-onboarding-wide`), not 560–760 by step; Back is in the button row under the content, as on the phone, not a round button above the step; Skip sits beside the "Step N of M" overline; the join panel reads "Join a Cocon" on the code step and "Join {family}" after (saved full name); medium keeps the phone top bar and Back pill (only Join is drawn at medium); the step panel stops at AppFrame's 1200 on wide web windows (032-later L192). Crossing 960 swaps the frame, so a field being typed in loses focus; what was typed and picked stays (SC-002 test). Onboarding paddings from 600 are layout tokens (`layout-onboarding-*`). Tracking: nothing to add, `layout_tier` is already on every event (spec 063).
- 2026-12-01: Plan from 960: the two choice cards are `RadioCard stacked` (the places-left tag on its own line under the label, both cards the same height, as in OC-Onboarding-Wide-Plan). Beside the label, the tag was squeezed out of sight in a half-width card (Gabriel).
