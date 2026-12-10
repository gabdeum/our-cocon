# HomeRecipeCard

Home's compact recipe card (OC-HomeRecipeCard, OC-HomeRecipeStates, spec 096 FR-010–FR-013): the latest recipe, tonight's dinner, or a recipe being cooked.

## Specs

| Part | Spec |
| --- | --- |
| Card | min 96, radius 24, padding 8, gap 12 between photo and text |
| Photo | 80 × 80, radius 18; none: `surface-page` (dark: `ink-lift`) with the recipes icon |
| Chip | 22 tall, pill, padding 0 8, icon 14 + 12/900, one line |
| Title | 17/900, one line |
| Info | 13/700, one line |
| Carousel (`HomeCarousel`) | two or more cooking: 300 cards, gap 8, out to the screen's edges, snap to each card's start, the next one peeking, no scrollbar |

| State | Card | Chip | Info |
| --- | --- | --- | --- |
| Latest | `peach`, ink text | white "Latest recipe" + recipes icon | `peach-ink` |
| Tonight | `peach` | `ink` "Tonight" + moon, `surface-page` text | `peach-ink` |
| Cooking | `ink`, `surface-page` text | `honey` "Cooking · step {n}" + pot | a running timer in `honey`, else `on-ink` |

## Cooking menu

A ⋮ (36 × 44, `surface-page` icon) swaps the content for the title (15/900) and three equal 44 buttons, radius 14: Resume (`honey`, ink 14/900), Done (`ink-lift`, `surface-page` 14/800), Stop (`ink-lift`, `danger-on-ink` 14/800). The ⋮ becomes ✕ (on `ink-lift`). Stop asks first (a Dialog); Done doesn't.

## States

The card is a link ("Open {title}", "Resume {title}"); the menu's buttons are off offline (look kept).
