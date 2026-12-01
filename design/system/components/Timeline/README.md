# Timeline

A short numbered sequence on a white card: how the free month goes on the onboarding Plan step (OC-Onboarding-Plan, spec 088). "Today", "Day 25", "Day 30".

## Specs

| Part | Spec |
| --- | --- |
| Card | white `surface-card`, radius 22 (`xl`), padding 16, 12 between rows |
| Disc | 32 round, number 15/900 ink; the first `honey` (now), the others `surface-soft` |
| Title | 16/800 ink |
| Line | 15/600 ink-muted, wraps |
| Row | disc then text, gap 12, aligned to the top |
| `row` | the steps side by side in equal columns, gap 18, padding 18; each disc above its title and line, gap 8 (onboarding Plan from 960, spec 089) |

## States

None: it isn't interactive. The rows can change with a choice next to it (the Plan step's labels change with the track).

## Accessibility

A `list` labelled by its subject ("How your free time works"), one `listitem` per row; the numbers are hidden from screen readers (the list order says it).

## Rules

- 2 to 4 rows. For steps someone follows (a recipe), use StepCard.
- Plain words, no dates the person must compute: "Day 25", "5 days before the end".
