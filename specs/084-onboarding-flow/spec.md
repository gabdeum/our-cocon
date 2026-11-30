# Feature Specification: 084 — Onboarding flow (create or join a Cocon)

**Status**: Draft · **Depends on**: 003 (accounts, families, invites), 029 (Menu and Settings), 033 (members and colours), 076 (languages: `members.language` and the language picker). 085–088 fill in the Settings, Invite/Join, Assistant and Plan steps; build 084 first with those steps as simple pass-through screens.
**Input**: A guided first-run flow that lets a newcomer either create a new Cocon or join their family's, and sets up everything needed so the app works from the first tap.
**Design**: `design/ui/OC-Onboarding.md`; screens `design/screens/OC-Onboarding-*.dc.html`.

## User Scenarios & Testing

### User Story 1 — Create a new Cocon (P1)
Gabriel signs in for the first time with no family. He goes Welcome → About you → Name your Cocon → Settings → AI assistant → Plan → Invite, then lands on Home.
**Acceptance**:
1. **Given** a signed-in account with no member row, **When** the app opens, **Then** it shows `/onboarding` (Welcome) instead of Home.
2. **Given** he taps "Create The Martin Cocon" on step 2, **Then** the family and his member row (role Owner) are created right then, so the later steps save into a real family.
3. **Given** he finishes Invite (or taps "Done for now, open our Cocon"), **Then** he lands on Home and never sees onboarding again on any device.

### User Story 2 — Join with a code (P1)
Léa taps "Join my family's Cocon", types 482 917, sees "The Martin Cocon · Gabriel invited you · 2 members", taps Join, then About you (name and colour) → Your settings → AI assistant → You're in → Home.
**Acceptance**:
1. **Given** a valid code, **Then** the invite card appears as soon as the 6th digit is typed (no submit button for the code).
2. **Given** she taps "Join the Martin Cocon", **Then** her member row is created (role Can edit), and the creator gets the existing "joined" notification from spec 003, if any.
3. Joiners never see the Plan step or the Invite step.

### User Story 3 — Open an invite link (P1)
**Given** Léa opens `ourcocon.com/join/<token>` with no account, **When** she signs in (spec 003), **Then** onboarding opens straight on Join with the code filled in and the invite card showing. Welcome is skipped.

### User Story 4 — Come back later (P2)
**Given** Gabriel closes the app on step 4, **When** he reopens it on any device, **Then** he resumes on step 4 with everything he already chose.

### Edge cases
- Signed-in user who already has a member row and opens an invite link to another family: show "You're already in the {family} Cocon. One Cocon per person for now." with "Open my Cocon". No second membership.
- An invite for a managed member (spec 033 FR-006): the invite card reads "Join as James?" and About you is pre-filled with that member's name and colour.
- Family name left empty: the button reads "Create Our Cocon" and the family is saved as "Our Cocon".
- Back on step 3 after creating the family: steps 1–2 stay editable; changing the family name renames it, never creates a second family.
- No network on a step's main button: keep the screen, show "Couldn't save. Check your connection and try again." and keep the inputs.

## Requirements

- **FR-001**: Route group `/onboarding` with screens `welcome`, `about-you`, `name-cocon`, `settings`, `assistant`, `plan`, `invite`, `join`, `join-settings`, `join-assistant`, `join-done`. The app's root gate sends a signed-in user with no member row to `/onboarding`, and a user with `onboarding_completed_at` null to their saved step.
- **FR-002**: Progress bar per path: create = 6 segments (About you, Name, Settings, Assistant, Plan, Invite), join = 4 (Code, About you, Settings, Assistant). Done segments `olive-muted`, current `olive`, upcoming `line-strong`. Welcome and You're in have no bar.
- **FR-003**: About you has two versions. Create (`OC-Onboarding-AboutYou`): "Step 1 of 6", title "What should your family call you?", Continue → Name your Cocon. Join (`OC-Onboarding-JoinAboutYou`): "Step 2 of 4", title "What should the {family name}s call you?", Continue → Your settings, Back → Join.
- **FR-004**: About you saves `members.display_name` (pre-filled from the account name, required, trimmed, 1–30 characters) and `members.color` from the spec 033 member palette, shown as all 8 swatches in a grid (4 × 2 on phone, 8 in a row on wide screens), each named under it. Create: all free, the first pre-selected. Join: colours already used by a member of that family (account or managed) show that member's initial on the swatch and their first name under it, can't be picked (`aria-disabled`), and the label row reads "{free} of 8 free"; the first free colour is pre-selected. A live preview row shows the colour on a sample item.
- **FR-004b**: If all 8 colours are taken, every swatch is pickable again (colours repeat, spec 033) and the hint reads "All colours are taken, so pick any. Your initial keeps you apart."
- **FR-004c**: Two people joining at the same time can't end up with the same free colour: the save checks it and, if taken meanwhile, keeps them on the screen with "Someone just picked that colour. Choose another."
- **FR-005**: Name your Cocon saves `families.name` as "The {family name} Cocon" from the typed family name (1–30 characters); the preview card and the button label update as the person types.
- **FR-006**: Steps Assistant (087) and Plan (088) can be skipped; Settings has no Skip (its values are already filled, 085). Invite's secondary action finishes onboarding.
- **FR-007**: Progress is stored on the member: `onboarding_step` (text) and `onboarding_completed_at` (timestamptz). Completing sets `onboarding_completed_at`; the root gate never shows onboarding again.
- **FR-008**: The Welcome screen has a language pill top-right showing the detected language (085); tapping opens the language picker.
- **FR-009**: "Already have an account? Sign in" on Welcome goes to the existing sign-in (spec 003).
- **FR-010**: Every step saves on its main button, not on each keystroke. Nothing is lost on Back.

## Success Criteria
- **SC-001**: A new user creates a Cocon and reaches Home in under 2 minutes in a test session.
- **SC-002**: 90% of people who start onboarding reach Home (PostHog funnel).
- **SC-003**: Resume works across devices (end-to-end test: stop on step 4 on web, reopen on iPhone, land on step 4).
- **SC-004**: An invite link never shows the Welcome screen (end-to-end test).

## Tracking (PostHog)
| Event | Properties |
| --- | --- |
| `onboarding_started` | `path` (create, join, link) |
| `onboarding_step_viewed` | `path`, `step` |
| `onboarding_step_completed` | `path`, `step`, `skipped` (bool), `seconds_on_step` |
| `onboarding_family_created` | `has_family_name` |
| `onboarding_joined` | `via` (code, link), `as_managed_member` |
| `onboarding_color_chosen` | `path`, `color`, `was_preselected`, `free_count` |
| `onboarding_completed` | `path`, `total_seconds`, `assistant_connected`, `plan_track` (create only), `invites_sent` |

## Warnings and errors
- Name empty: "Add your name so your family knows it's you."
- Name too long: "Keep it under 30 letters."
- Save failed: "Couldn't save. Check your connection and try again."
- Already in a family: "You're already in the {family} Cocon. One Cocon per person for now."
- Colour taken meanwhile: "Someone just picked that colour. Choose another."

## Needs your attention
- One Cocon per person is assumed (matches spec 003). Say if a person can belong to two families.
- Joiners get the role "Can edit" (no kids/admin roles, per your earlier decision).
- I store progress on the member row. If spec 003 already has a profile table for per-person data, put `onboarding_step` and `onboarding_completed_at` there instead.

## Changelog
- 2026-11-29: First draft from the onboarding canvas.
- 2026-11-30: Join path gets its own About you with the colour picker, showing which colours family members already use. Create path uses the 8 member colours too.
- 2026-11-30: Filed as 084 from cocon-onboarding-handoff-20261130 (placeholders O1–O6 → 084–089); Depends on points at the repo's specs.
- 2026-11-30: Built (PR A with 085). `/onboarding/*` replaces `/welcome/family` (it redirects); the gate sends people without a family to Welcome and resumes an unfinished member on their step (`members.onboarding_step`, `onboarding_completed_at`, `set_onboarding_step`; existing members were marked done). Create: About you picks the colour, Name your Cocon makes the family with it (`create_family(…, pick)`) and renames it on the way back (`rename_family`, owner only). Join: an invite link opens Join with the card (who's in, from `invite_status`), "Join" makes an editor on About you; `set_member_color` refuses a colour someone has unless all 8 are taken (FR-004b/c). New in the design system: CodeInput, WelcomeHero, ColorSwatch `round`, QuestionProgress `thin`. Deviations:
  - Join screens use the family's full name (BUILD-PLAN Q11): "Join The Martin Cocon", "Welcome to The Martin Cocon, Léa"; Join About you's title is "What should your family call you?".
  - A joiner has no Back on About you: they're already in the family, so there's no code to go back to.
  - Welcome's language pill has no globe icon (the icon set has none); it shows the language name.
  - `onboarding_completed.plan_track` is `founders` (bool, create only; Q8). Welcome sends `onboarding_started`, not a step event.
  - The colour-taken check runs when About you saves (`set_member_color`), not in `accept_invite`.
  - Typed 6-digit codes find nothing until 086; a pasted link works.
  - The settings, assistant, plan and invite steps move on without content until 085–088.
- 2026-11-30: L187 done with it: Settings › Family has a "Family name" row (owner only; other members see the name). Name your Cocon's "change it any time in Settings" now holds.
- 2026-11-30 (085): the Settings and join Settings steps are real (spec 085); Assistant, Plan and Invite still move on until 086–088.
- 2026-11-30: the step bar (back, progress, Skip) stays fixed at the top while the step scrolls; the Cocon mark replaces the house on Welcome and in the Name your Cocon preview; a step already reached can be tapped in the bar to go back to it; Welcome's language pill opens Menu › Language's choices in the app's menu sheet (popover from 600); the Cocon mark is top left of the step bar and "Back" is a soft pill button left of the main button (Gabriel).
- 2026-12-01: Welcome's title is now "Everything your family shares, in one cosy place." and the lead starts "Plans, reminders, groceries, recipes and more:" (Gabriel: recipes aren't the main use). Signing in no longer flashes Home's empty tabs before onboarding: the session gate covers the screen while the family loads and while a redirect is on its way. About you starts empty instead of "New member". The Welcome hero's first avatar reads E (was M).
