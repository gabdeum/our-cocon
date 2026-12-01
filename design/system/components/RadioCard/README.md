# RadioCard

One choice of a short single-choice list, each on its own white card: "1. Which ingredient?" (OC-ScaleIng).

## Specs

| Part | Spec |
| --- | --- |
| Card | white, radius 16, min 52 tall, padding 0 14, gap 12; 8 between cards |
| Radio | 26 × 26 olive (as ListRow) |
| Label | 16/700 ink; 800 when chosen |
| Value | right-aligned 16/600 ink-muted ("200 g", "2 (300 g)") |
| Chosen | 2 px `olive` border |
| Sub-line (optional) | 13/600 ink-muted under the label ("Takes about a minute") |

### With a tile (choice card, OC-Onboarding-Assistant, spec 087)

| Part | Spec |
| --- | --- |
| Card | white, radius 22 (`xl`), min 64 tall, padding 10 14, gap 12 |
| Tile | IconTile `lg` 44 with the assistant's letters and tone, first |
| Label | 17/900 ink, sub-line under it |
| Radio | last, on the right |

### Large, without a tile (OC-Onboarding-Plan, spec 088): `size="lg"`

| Part | Spec |
| --- | --- |
| Card | as with a tile: white, radius 22, min 64 tall, padding 10 14 |
| Label | 17/900 ink; an optional honey `Tag` after it ("37 places left"), wrapping under it when narrow |
| Sub-line | 13/600 ink-muted, any length ("Answer a few quick questions every 2 weeks…") |
| Radio | last, on the right |

`stacked` (cards side by side, OC-Onboarding-Wide-Plan, spec 089): the tag on its own line under the label, the radio level with the label, and each card as tall as its row.

The tag is read with the label: "Up to 6 months free, 37 places left, Answer a few…".

## States

Pressed: `surface-soft`. Focus: 3 px olive outline. `role="radio"` with `aria-checked`, inside a labelled `radiogroup`.

## Rules

- Use when each choice needs room for a value or a short explanation (with `tile` for a choice of apps, like the AI assistants); for settings in a list use ListRow with a radio.
