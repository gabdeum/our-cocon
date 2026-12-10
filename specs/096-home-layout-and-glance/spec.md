# 096 — Home v2: layout, day sentence and quick buttons

**Status**: Ready · **Depends on**: 028 (Home, incl. its calendar card: `design/ui/CalCard.md`), 020 (grocery list), 040 (agenda), 056–057 (Reminders data and screens: `reminders_home`, Reminders screen "Mine"), 068 (Home on larger screens)

Screens: `design/screens/OC-HomeV2.dc.html` (normal day), `OC-HomeV2Busy.dc.html`, `OC-HomeV2Empty.dc.html`. UI spec: `design/ui/OC-HomeV2.md`. The tab bar drawn in the sources is a placeholder: keep the app's TabBar.

## Functional requirements
- **FR-001 Order.** Header (logo + family avatars, unchanged) · date · "Hi {first name}" · day sentence (FR-002) · quick buttons (FR-003) · cooking carousel when something is cooking (099) · Today's plans (097) · My to-dos (098) · recipe card when nothing is cooking (099) · Latest activity (100).
- **FR-002 Day sentence** under the greeting, computed on load and on focus:
  1. No plans and no to-dos today → "Nothing planned today. Enjoy the quiet."
  2. A birthday today and/or someone away on a multi-day plan → "Big day: it's {name}'s birthday and {member} is in {place}." (use the parts that exist), then rule 4.
  3. Otherwise "Busy day ahead." when plans + to-dos ≥ 6, else "A calm day." Then rule 4.
  4. Append "First up: {next timed plan} at {time}." if one is still ahead today; else "First up: {top to-do}." if any; else nothing.
- **FR-003 Quick buttons** (3 equal tiles, number + label on one line):
  | Tile | Count | Opens |
  | --- | --- | --- |
  | Plans (honey, calendar icon) | everyone's plans today, not counting multi-day plans or birthdays | Calendar, agenda, scrolled to today |
  | To-dos (light olive, check icon) | my open to-dos: due today or overdue, not snoozed | Reminders screen, "Mine" |
  | To buy (peach, cart icon) | unticked grocery items | Grocery list |
  Counts update live. Zero shows "0".
- **FR-004 Removed from Home:** the old calendar card toggle (Today / This week) and its "+", the old Reminders card ("+", Mine/Everyone's toggle, snoozed count, person dots, ⋮), and the two count tiles (to buy, family recipes).
- **FR-005 Card header pattern** for every Home card: 36 px rounded icon tile + title, nothing else.

## Success criteria
- **SC-001** Unit tests for FR-002 with: empty day, calm day, busy day, birthday only, trip only, birthday + trip, no timed plans left.
- **SC-002** Each quick button lands on the right screen and filter (UI test).

## Tracking (PostHog)
| Event | Properties |
| --- | --- |
| `home_quick_button_tapped` | target (plans, todos, groceries), count |

## Needs your attention
- Thresholds: "Busy" from 6 plans + to-dos. Change if it feels off.
- The day sentence counts only *my* to-dos but *everyone's* plans.

## Changelog
- 2026-12-09: Ready. From the Home v2 canvas.
