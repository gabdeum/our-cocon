# 098 — Home: My to-dos card

**Status**: Ready · **Depends on**: 096, 056–057 (Reminders data and screens: `reminders_home`, drawer)

Source: `design/screens/OC-HomeTodosCard.dc.html` (prop `variant`: default, empty).

## Functional requirements
- **FR-001 Header**: check icon (light olive tile) + "My to-dos". No toggle, no "+".
- **FR-002 Scope**: to-dos assigned to me or to Everyone, open, not snoozed, overdue first then today by time (`reminders_home` with assignee = me).
- **FR-003 Row**: tick box · title · detail line · late badge ("2d late") on the right. No person circle, no ⋮. Tap the box to complete (struck through until Home is left, then the next one moves up). Tap the row to open the reminder drawer.
- **FR-004 Top 3**, then footer "See all {n} to-dos" (n = all of mine, overdue included) when more than 3, else "See all to-dos". Opens the Reminders screen on "Mine".
- **FR-005 Empty**: "Nothing to do today." + "Next one: {title}, {day}." (omit the second line if none upcoming).

## Success criteria
- **SC-001** A to-do assigned to Eva never appears in Gabriel's card; one assigned to Everyone does.

## Tracking (PostHog)
| Event | Properties |
| --- | --- |
| `reminder_completed` | source = home (existing event) |
| `home_todos_see_all` | count |

## Changelog
- 2026-12-09: Ready.
