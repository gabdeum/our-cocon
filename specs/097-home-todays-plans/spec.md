# 097 — Home: Today's plans card

**Status**: Ready · **Depends on**: 096, 033–035 (members, calendar engine, events), 040 (agenda), 041 (event Type: Travel, Birthday), 043 (private and surprise events), 035 FR-006 and 028 FR-004 (birthdays)

Source: `design/screens/OC-HomePlansCard.dc.html` (prop `variant`: default, busy, empty).

## Functional requirements
- **FR-001 Header**: calendar icon (honey tile) + "Today's plans". No toggle, no "+".
- **FR-002 Multi-day block** (beige, only when it has something): one line per type, each with its icon, items stacked under it:
  - Trips (plane): multi-day events whose type is Trip/Travel. "{title} · day {n} of {m} · {who}".
  - Birthdays (candle): birthdays today. "{name}'s birthday · {age} today" (age only if the birth year is known).
  - Other multi-day plans (calendar): "{title} · until {date} · {who}".
  Order: trips, birthdays, other. Tapping a line opens that event.
- **FR-003 Rows**: everyone's plans today (respecting private/surprise rules), excluding FR-002 items, sorted by start (time-of-day slots by their start). Row: member circle (26 px, initial, member colour) · title · detail "{time or slot} · {who/driver line}" · "Now" badge while it's happening. Tapping opens the event.
- **FR-004 Top 3** rows, then footer "See all {n} plans today" (n = all plans today) when there are more than 3, else "See all plans". Opens the agenda at today.
- **FR-005 Empty**: "Nothing planned today." + "Next up: {title}, {day} {time or slot}." for the next plan within 14 days (omit the line if none). The multi-day block still shows if it has items.

## Success criteria
- **SC-001** A surprise event is never shown to the person it's hidden from (test with 043 fixtures).
- **SC-002** Two trips + a birthday + school holidays renders as 3 type lines, 4 items (busy variant).

## Tracking (PostHog)
| Event | Properties |
| --- | --- |
| `home_plan_opened` | from (row, multi_day) |
| `home_plans_see_all` | count |

## Changelog
- 2026-12-09: Ready.
