# Feature Specification: 087 — AI assistant step (create and join)

**Status**: Draft · **Depends on**: 025 (AI assistants), 084
**Input**: Offer to connect the person's own AI assistant during onboarding, pitched as "your assistant knows you best", with events, reminders and recipes as the main uses.
**Design**: `OC-Onboarding-Assistant.dc.html` (create), `OC-Onboarding-JoinAssistant.dc.html` (join); `design/ui/OC-Onboarding.md` § Assistant.

## User Scenarios & Testing

### User Story 1 — Connect during setup (P1)
**Given** the Assistant step, **When** Gabriel picks Claude and taps "Connect Claude", **Then** the existing connect flow from spec 025 runs and he comes back to the next onboarding step with Claude connected.

### User Story 2 — Joiner sees what the family uses (P1)
**Given** Gabriel already connected Claude, **When** Léa reaches the join Assistant step, **Then** she sees "Gabriel already uses Claude with your Cocon." and Claude is pre-selected with the sub-line "Same as Gabriel · about a minute".

### User Story 3 — Later (P1)
**Given** the step, **When** she taps "Skip" or "I'll do it later in Settings", **Then** onboarding moves on and nothing is connected.

### Edge cases
- Connect flow cancelled or failed: come back to this step with "That didn't connect. Try again or do it later in Settings."
- Several family members use different assistants: the callout lists up to two ("Gabriel uses Claude, Marie uses ChatGPT").
- Nobody connected yet: no callout; nothing pre-selected on join; Claude pre-selected on create (or the last one used; see Needs your attention).

## Requirements

- **FR-001**: Choices: ChatGPT, Claude, Gemini, as cards with a radio; one pre-selected (FR edge cases). Main button "Connect {name}"; secondary "I'll do it later in Settings"; "Skip" top-right.
- **FR-002**: Create copy: title "Bring your AI assistant"; lead "Your assistant already knows you best: what you like, how you cook, how your week runs. That makes it the best helper to add events, set reminders and create recipes in your Cocon."; example prompt "“Add swimming on Saturday at 10:00 and remind me to pack the bag the night before.”"
- **FR-003**: Join copy: title "Ask your AI assistant to help the family"; lead "Your assistant already knows you best, so it's the best helper to add events, set reminders and create recipes in the {family} Cocon, your way."
- **FR-004**: Footer line: "Only you are connected. Everything your assistant changes is marked, like “Added by {name} via {assistant}”, and can be undone." (create) / "You connect with your own account…" (join).
- **FR-005**: The family callout reads the spec 025 connections table, per member, first names only.
- **FR-006**: Never say MCP, server or token in this UI.

## Success Criteria
- **SC-001**: Share of people who connect an assistant during onboarding (PostHog), split by path.
- **SC-002**: Returning from the connect flow always lands on the next step (end-to-end test, each assistant).

## Tracking (PostHog)
| Event | Properties |
| --- | --- |
| `onboarding_assistant_selected` | `assistant`, `path`, `preselected` |
| `onboarding_assistant_connected` | `assistant`, `path` |
| `onboarding_assistant_skipped` | `path`, `how` (skip, later) |

## Warnings and errors
- Connect failed: "That didn't connect. Try again or do it later in Settings."

## Needs your attention
- Create path pre-selects Claude in the mockup. I'd pre-select nothing and let the person pick; say which you prefer. **Decided (build plan Q6): nothing pre-selected on create.**
- Logos: the mockups use initials. Use the official logos only if each brand's guidelines allow it in this context. **Decided (Q6): Settings › AI assistants' letter tiles.**

## Changelog
- 2026-11-29: First draft, "knows you best" positioning, events, reminders and recipes as examples.
- 2026-11-30: Filed as 087 from cocon-onboarding-handoff-20261130 (placeholders O1–O6 → 084–089); Depends on points at the repo's specs.
- 2026-12-01: Built (PR #152, with 086 and 088). New `family_assistants()` (each other member's assistant: Claude, ChatGPT or Gemini, active connections only; member ids only, the app names them; not for assistants' own tokens) feeds the join callout and pre-selection (the assistant most members use, ties to the latest). Connect reuses Settings › AI assistants' guided sheet (moved to `ConnectSheet.tsx`), which on this step also checks again when the person comes back to the app; found, the next step opens. Closing the sheet without connecting shows the FR warning. Deviations: nothing pre-selected on create and the main button reads "Pick your assistant" until a card is picked (Q6); the join lead uses the saved name ("…in The Martin Cocon, your way", Q11); tiles are Settings › AI assistants' letters and colours (logos, Q6); `RadioCard` gained `sub` and `tile` for the cards; the connect sheet's ChatGPT instructions name ChatGPT's own "MCP app" menu (the step itself never says MCP, server or token). `onboarding_completed.assistant_connected` is now true when the step connected one. Events: `onboarding_assistant_selected` is sent on "Connect {name}" (each try), not on each card tap; the connect sheet also sends spec 025's `ai_connect_started`, `ai_connected` and `ai_connect_failed`, as in Settings. Until a card is picked the footer reads "via an AI assistant". SC-002 end-to-end with the real assistants is 032-later L190.
