# CheckinRow

A family check-in among the reminders (spec 082): it opens the check-in form instead of being ticked off.

Reference: `design/screens/OC-CheckinReminderRow.dc.html` (inline styles are the exact values; build with tokens). Behaviour: `design/ui/feedback-surveys-ui.md` › Check-in reminder row.

## Specs

| Part | Spec |
| --- | --- |
| Row | min 72, `surface-soft` fill, radius 16, padding 14, gap 12; sits among ReminderRows with their 1.5 px `line` divider (none under the last) |
| Icon disc | 44, `honey`, speech-bubble icon (`chat`) 22, ink |
| Text | title 16/900; detail `caption` 13/600 ink-muted: "Cooking mode and groceries · 5 questions" |
| Tag | "+1 month": `tag` 12/800, `sage` fill, `olive-deep` text, pill (founders only); on the title's line, 8 after it (under it when the title fills the line). No chevron (Gabriel, 2026-12-04: tighter) |
| ⋮ | IconButton `soft` (44) with `more-vertical`, `aria-haspopup="menu"`, after the text: opens the check-in's menu sheet (Later, Skip) |

## Variants and states

| State | Look |
| --- | --- |
| Open | as above; the disc, text and tag are one button ("Open the 2-minute check-in"), pressed `surface-soft-pressed` |
| Snoozed (`snoozed`) | the "Snoozed" pill (surface-card, 12/900 ink-muted, padding 3 8) in the tag's place; the detail says when it's back |

## Rules

- No tick box: a check-in is done by sending its form, or skipped from its ⋮.
- In the calendar it's a ReminderListRow / DayReminderRow with `checkin` (a 32 honey disc in the tick box's place) and `menu` (the same ⋮).
