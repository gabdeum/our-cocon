# CalCard

Home's calendar card: what's on today or this week, with Add event and a way into the calendar (spec 028).

Reference: `design/screens/CalCard.dc.html`, `OC-CalCardWeek.dc.html`, `OC-CalCardDay.dc.html`, `OC-CalCardEmpty.dc.html` (inline styles are the exact values; build with tokens). Behaviour: `design/ui/CalCard.md`.

## Specs

| Part | Spec |
| --- | --- |
| Card (`CalCard`) | surface-card, radius 26, padding 12 16 8, gap 8, no shadow; a region named "Family calendar" |
| Header | left: SegmentedControl "Today" · "This week" (light, items 40 tall) or a 20/900 title ("This week", "Calendar"); right: olive "+" 44 circle, icon 22, "Add event" |
| Banner (`CalCardBanner`) | surface-soft, radius 16, padding 10 12, gap 10, 44 tall at least: 20 px icon in peach-ink (cake for birthdays), text 15/800. A link |
| Today rows | `EventListRow size="sm"` (ListRow README) |
| This week | `WeekStrip`, then up to 5 rows in `WeekEventGroup`s (one per day) and a "See all (N more)" link |
| A day picked | Header row min 36: date 15/900 ("Wednesday, Oct. 28") and the Link "Whole week"; that day's `EventListRow size="sm"`s, or 15/700 ink-muted "Nothing planned on Thursday."; "+" reads "Add event on Wednesday" |
| Empty | 16/700 ink-muted line, then an ink Button 56 tall "+ Add event" |
| Footer | "Open calendar" 15/800 olive with a chevron-right, 44 tall (34 drawn, raised to the touch minimum), 1.5 px `line` divider above, padding-top 6. None in the empty state. With a `hint`: 14/700 ink-muted at the right, then an ink-muted chevron ("See all reminders · 2 more today · 1 snoozed") |
| Reminders card (spec 057) | The same card: title "Reminders (5)" 20/900 (the open ones), the "+" is "New reminder", ReminderRows, footer "See all reminders" with no hint, as the calendar's (2026-12-04; `OC-HomeReminders.dc.html` still draws the hint) |

## States

| State | Look |
| --- | --- |
| Offline | "+" at `opacity-dimmed`, not tappable (decision 11) |

## Rules

- The toggle shows only when there's something today, and isn't remembered.
- Rows are links and strip days toggle buttons; the card itself isn't tappable.
- A picked day isn't remembered; switching Today · This week clears it.
