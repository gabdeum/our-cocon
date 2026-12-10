# MultiDayBlock

The beige block at the top of Today's plans (OC-HomePlansCard, spec 096 FR-005): what spans today rather than happening at a time. One line per type, each with its icon, items stacked; hidden when empty.

## Specs

| Part | Spec |
| --- | --- |
| Block | `surface-soft`, radius 12, padding 8 10, margin-bottom 6; type lines 6 apart, items within a type 4 apart |
| Icon | 16, `peach-ink`: plane (trips), candle (birthdays), calendar (several days); named for screen readers |
| Item | name 14/800 then detail 14/700 `ink-muted`, one line: the detail is cut ("…") before the name |
| Order | trips, birthdays, other multi-day plans |

## States

Each item is a link to its plan (22 tall, the target reaches 44 with hit slop); pressed `surface-soft-pressed`.
