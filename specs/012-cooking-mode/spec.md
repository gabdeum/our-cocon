# Feature Specification: Cooking mode

**Feature Branch**: `012-cooking-mode` · **Status**: Built · **Depends on**: 009, 010
**Input**: A distraction-free, scrolling, step-by-step view for cooking at the counter.
**Design**: canvas `OC-Cook`; Patterns.md "Cooking mode"; components Progress (`--cook`), TimerCard (dark), Callout, StatusBanner (`oc-awake`), TimerPill, Button.

## User Scenarios & Testing

### User Story 1 — Follow steps hands-free-ish (P1)
**Acceptance**:
1. **Given** step 1 is current, **When** I tap "Next step", **Then** the page scrolls smoothly so step 2 is at the top, step 2 is full opacity and the others are dimmed.
2. **Given** I swipe up, **Then** the step bar and "Step N of M" follow the step whose top passes 35% of the scroll area.
3. **Given** I tap the 5th segment of the bar, **Then** it jumps to step 5.

### User Story 2 — Timers right in the step (P1)
**Given** a timed step, **Then** a large dark TimerCard with −1/+1 and Start/Pause sits in it, and started timers show in the header pill.

### User Story 3 — The screen doesn't sleep (P1)
**Given** cooking mode is open and "Keep screen on" applies (spec 027), **Then** the screen doesn't lock, and the header shows "Screen stays on" when no timer pill is shown.

### Edge cases
- The last step's Next button reads "Finish": it closes cooking mode and returns to the recipe, with no prompt.
- Cooking mode uses the recipe page's current servings, variants and units.
- On the web the screen stays on through the Wake Lock API where supported; otherwise a muted hint explains it.

## Requirements

- **FR-001**: Fixed header (Exit, pill or awake chip, step bar, "Step N of M · Serves 6"); scrolling body with scroll-snap; fixed footer (Back ⅓, Next ⅔, 60 tall).
- **FR-002**: Each step section is at least 500 px tall; non-current steps are at `opacity-dimmed` with a 250 ms transition.
- **FR-003**: Step text uses `body-cook` (21/600) with honey amount highlights.
- **FR-004**: Programmatic scrolling from Next, Back or a bar tap suppresses scroll-tracking for 700 ms to avoid flicker.
- **FR-005**: Keep-awake turns on when entering and off when leaving.

## Success Criteria
- **SC-001**: In testing, users complete a 6-step recipe without touching anything but Next, timers and Exit.

## Tracking (PostHog)
| Event | Properties |
| --- | --- |
| `cooking_started` | step_count |
| `cooking_finished` | step_count, minutes |
| `cooking_exited` | at_step, step_count |
| ~~`cook_screen_awake_toggled`~~ | removed 2026-11-25 |

## Warnings and errors
All copy is in the States tables of the UI specs for: OC-Cook. New messages go there and in `strings/en.ts` first.

## Needs your attention
None.

## Changelog
- 2026-10-13: Ready. Decisions 1–34 applied; tracking added.
- 2026-10-20: Built. `/recipes/[id]/cook` (full-screen modal; the recipe page moved to `app/recipes/[id]/index.tsx`). Opens with the recipe page's servings and variants on this device; units are metric until 013 (032-later L22). Keep-awake through `expo-keep-awake` (Wake Lock on the web, asked for again when the tab comes back); "Keep screen on" and the thermometer are on until 027 (L14, L21). New design-system component `CookLayout` (with `CookSection`) for the frame. The step-timer rules moved into one hook shared with the recipe page. Events `cooking_started`, `cooking_finished`, `cooking_exited`. Also did 032-later L19: "Go to step" on a step timer's card in Timers opens cooking mode at that step (`?step=<stepId>`). Deviations: the header shows the TimerPill only while a timer is *running* (TimerPill README, 011), so with only paused timers the "Screen stays on" chip shows; the muted hint for browsers without Wake Lock ("This browser may let the screen lock.") and the loading, error and no-steps states were added to OC-Cook.md, as they weren't drawn. `cooking_exited` is also sent when cooking mode is left by the system or browser back (at the step it was on); a deleted recipe shows the "couldn't open" state; event step counts are capped at 200 (no step limit yet, 032-later L23).
- 2026-10-20: Removed the "Step {n}" overline above each step in cooking mode; the header's "Step {n} of {m}" already shows it (OC-Cook.md and CookLayout README updated).
- 2026-10-24: With Gabriel: a "Cooking options" button (settings icon) in the header, in place of the "Screen stays on" chip, opens a sheet with a "Screen stays on" switch (for this visit, starting from the setting; the no-Wake-Lock hint is now its hint; event `cook_screen_awake_toggled`) and the recipe page's "…" options (one `MoreOptions` component for both; changes are remembered for the recipe page). On the first step Back reads "Exit" and leaves cooking mode (`cooking_exited`); it was doing nothing. The buttons that leave cooking mode (that Exit, and Finish) are ink with a close or check icon. Scrolling snaps harder: mandatory snapping that never skips a step's start on the web, and a step taller than the screen also rests with its end at the bottom of the screen before the next step (`snapPoints` in `lib/cooking.ts`, also used for `snapToOffsets` on the iPhone, with stops a screen apart in very tall steps). Opened from a step on the recipe page, it starts there and goes back to the recipe. OC-Cook.md, CookLayout README and Patterns.md updated.
- 2026-10-25: Gabriel saw a step opened from the recipe page land 3–4 steps early. Not reproduced in headless Chromium (every step of every seed recipe landed right, also with the CPU slowed 4×), so the likely cause was fixed: the jump happened once, as soon as the step was measured, so steps above it growing afterwards (fonts loading, text reflowing) or a page not yet tall enough left it short, and snapping then settled on an earlier step. The step bar showed the right step meanwhile, because it is set at once and scroll tracking pauses 700 ms, so nothing corrected it. Now, for 2 s after opening (`OPEN_SETTLE_MS`), every layout change scrolls to the step again, and when the pause ends, a scroll that stopped short of the step goes again; scrolling by hand or a jump ends this.
- 2026-10-28: Seen on the iPhone (Expo Go): the dark timer's clock was cut at the top (Nunito is 1.364 em tall and its line height was 1 em; the line is now that tall there, with negative margins keeping the box). Amount highlights had no padding or rounded corners and ran to the line's end when wrapping (the iPhone can't style text inside text): there, step text is laid out word by word (`stepWords`) and each amount piece is a rounded box. Scrolling keeps `decelerationRate="fast"`: `disableIntervalMomentum` was tried, but it doesn't apply to `snapToOffsets` and swipes skipped steps.
- 2026-11-10: With Gabriel: "Edit step {n}" in the "Cooking options" sheet opens the recipe form at the current step (`/recipes/[id]/edit?section=steps&step=<id>`, the step open and scrolled to), or, for a step a chosen variant adds or changes, that variant (`section=variants&variant=<id>`; `stepEditTarget` in `lib/cooking.ts`). Saving or cancelling returns to cooking mode at the same step. No new event: `recipe_edited` already counts the save. OC-Cook.md updated.
- 2026-11-12 (051, Gabriel's recipes review): leaving cooking mode keeps the cooking session in progress (✕ "Leave cooking mode, stays in progress"); the last step's button is "Done cooking", which logs it and opens the Done sheet (051 FR-002, FR-005).
- 2026-11-25 (Gabriel's feedback): the options sheet no longer has "Screen stays on" (event `cook_screen_awake_toggled` removed): the screen follows "Keep screen on while cooking" (Menu › Recipes, or the recipe's own setting, spec 027). It opens with a "Scaling" section: the recipe page's servings stepper (shared `useServings` / `ServingsStepper` / `ScaledByLine` in `components/recipes/Servings.tsx`, sends `servings_changed`), "Scaled by … · Reset" and "Scale by an ingredient ›" (moved out of the `MoreOptions` rows in cooking mode); the rest sits under "More". Servings or version changed while cooking are saved to the cook (`saveCookChoices`), which is now saved at the servings in force, a scale by an ingredient included (`cookServings`: 7½ → 8). Fix: resuming a cook threw away this device's scale by an ingredient (it rewrote the choices from the cook's whole servings); it's kept when the cook is at it. An update is enough.
- 2026-12-24: "Cooking options" groups its rows in the same white cards as the app's other menus (`ListGroup`). A crash reported when pausing or stopping a timer started from a step: the timer pill no longer sits in a zero-height wrapper and React Native goes to 0.88.2, which fixes a crash when views are removed (needs a new iPhone build). Not reproduced here: to confirm on a phone.
