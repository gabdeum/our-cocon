# Feature Specification: 088 — Free trial explainer and founding families

**Status**: Draft · **Depends on**: 084; 080 (Founders' circle: the feedback track, its 100 cap and `join_founders_circle`), 081–083 (check-ins). No subscription or entitlements spec exists yet (032-later L175)
**Input**: Before inviting the family, explain plainly how the free period works, and offer the extended free track in exchange for regular feedback, capped at 100 families.
**Design**: `OC-Onboarding-Plan.dc.html`; `design/ui/OC-Onboarding.md` § Plan.

## User Scenarios & Testing

### User Story 1 — Understand the free month (P1)
**Given** the Plan step, **Then** Gabriel reads three steps: "Today · Every feature, for everyone you invite.", "Day 25 · We remind you by email and in the app.", "Day 30 · Keep going for [PRICE] a month, or stop. Your recipes stay yours."

### User Story 2 — Join the founding families (P1)
**Given** 37 of 100 spots left, **When** he picks "[N] months free" and taps "Join the founding families", **Then** the family is on the feedback track and the timeline shows "5 days before the end" and "After [N] months".

### User Story 3 — Spots run out (P1)
**Given** 100 families already on the feedback track, **Then** that option is not shown and the button reads "Start my free month".

### Edge cases
- Two families take the last spot at the same time: the second one gets the standard month and sees "The founding spots just filled up. You're on the free month." on the next screen.
- Gabriel's own family (override from the subscription plans): can be set on the feedback track without counting toward the 100.

## Requirements

- **FR-001**: Choices: "1 month free" (standard) or "[N] months free" with the honey tag "[X] of 100 family spots left" and the line "In exchange, answer a few quick questions every 2 weeks about how your family uses the app."
- **FR-002**: Saves `families.plan_track` (`standard` | `feedback`) and `families.trial_ends_at`. Taking a feedback spot is atomic (a Postgres function that checks the count and inserts in one transaction).
- **FR-003**: No payment details are asked here. Billing is out of scope for this spec.
- **FR-004**: Only the creator sees this step. Joiners never do.
- **FR-005**: Reminder before the end: email (Resend) and in-app, 5 days before `trial_ends_at`, to the owner.

## Success Criteria
- **SC-001**: The 100-family cap can never be exceeded (concurrency test).
- **SC-002**: Share choosing the feedback track (PostHog).

## Tracking (PostHog)
| Event | Properties |
| --- | --- |
| `onboarding_plan_viewed` | `spots_left` |
| `onboarding_plan_chosen` | `track`, `spots_left` |

## Warnings and errors
- Spot lost to a race: "The founding spots just filled up. You're on the free month."

## Needs your attention
- Placeholders to fill: [PRICE] per month, [N] months for the feedback track.
- "No card needed today" is on the screen: remove it if the trial will ask for a card.
- If a subscription spec already exists in the repo, merge FR-002 and FR-005 into it instead of adding new columns.

## Changelog
- 2026-11-29: First draft.
- 2026-11-30: Filed as 088 from cocon-onboarding-handoff-20261130 (placeholders O1–O6 → 084–089); Depends on points at the repo's specs.
