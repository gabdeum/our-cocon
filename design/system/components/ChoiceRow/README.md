# ChoiceRow

One answer to a check-in question (spec 082): a rating, a choice, several choices, or Yes / No.

Reference: `design/screens/OC-Checkin.dc.html` (inline styles are the exact values; build with tokens). Behaviour: `design/ui/feedback-surveys-ui.md` › Question widgets.

## Specs

| Part | Spec |
| --- | --- |
| Row | min 52, pill radius, 2 px `line-strong` border, `surface-card`, label 16/800 ink, gap 12; rows 8 apart in a `ChoiceGroup` |
| Number badge (`mark={{ number }}`) | 40 round `surface-soft`, number 16/900; padding 0 8 (rating_5) |
| Radio dot (`mark="radio"`) | 22 round, 2 px `line-dashed` border; padding 0 16 (single_choice) |
| Checkbox (`mark="checkbox"`) | 24, radius 8, 2 px `line-dashed` border (multi_choice, top_n) |
| Pill (`size="pill"`) | Yes / No: 58 tall, equal widths side by side, 10 apart (`ChoiceGroup row`), label centred, no mark |

## Variants and states

| State | Look |
| --- | --- |
| Picked | `olive` fill and border, white label; badge white with an `olive` number; radio dot white ring with a white centre; checkbox white with an `olive` tick |
| Dimmed (`dimmed`) | top_n with its picks made: 40 % opacity, not pressable until one is unpicked |
| Pressed | `surface-card-pressed` |

## Rules

- `ChoiceGroup` is a `radiogroup` (one answer) or a `group` of checkboxes (`multiple`), named after the question. Each row is a `radio` or `checkbox` with `aria-checked`.
- Labels wrap at the largest text size; the row grows, nothing is cut.
