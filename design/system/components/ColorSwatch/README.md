# ColorSwatch

Member color picker tile.

Reference: `design/screens/OC-CalSettings.dc.html` (inline styles are the exact values; build with tokens). Used on the Family page: My color, and the Add and Change color sheets (spec 033).

## Specs

| Part | Spec |
| --- | --- |
| Grid | 4 × 2 in a white card, padding 14, gap 10 |
| Swatch | 60 tall, radius 18, member color; taken = initial 18/900; mine = 3 px white + 3 px ink ring |
| Picked (not mine) | same double ring, "Lilac, picked" (choosing a color for someone else) |
| A11y | `role="radio"` in a `radiogroup`, names "Sky, taken" / "Lilac, free" / "Honey, your color" |

## Round variant (spec 084, `variant="round"`)

Reference: `design/screens/OC-Onboarding-AboutYou.dc.html` and `OC-Onboarding-JoinAboutYou.dc.html`. Picking your own colour while setting up.

| Part | Spec |
| --- | --- |
| Grid | 4 × 2, gap 8, no card; `wide`: 8 in a row |
| Swatch | 46 round (50 when `wide`) inside a 58 ring (62), member colour; selected = 3 px `olive` ring |
| Caption | under it: the colour's name 13/700 ink-muted; taken: the member's first name 13/800 ink |
| Taken | the member's initial 18/900 on the swatch, `aria-disabled`, "Peach, taken by Marie" |
| Touch target | the whole cell, at least 78 tall |

## Rules

- Taken swatches can't be picked.
- When adding someone, free swatches come first (the caller orders the options).
