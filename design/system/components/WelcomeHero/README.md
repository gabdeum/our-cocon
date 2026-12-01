# WelcomeHero

The picture at the top of onboarding's Welcome (spec 084). It was needed because no existing component draws a decorative block, and app code may only use token sizes.

Reference: `design/screens/OC-Onboarding-Welcome.dc.html`, and `OC-Onboarding-Wide-Welcome.dc.html` for the wide layout.

## Specs

| Part | Spec |
| --- | --- |
| Block | 200 tall, radius 28, `surface-soft`, clips its circles; `tall` fills its column (the picture panel on wide screens, spec 089) |
| Tall | circles 300 `honey` (64 from the left, 96 from the top) and 220 `sage` (56 from the right, 72 from the bottom); avatars 104 with a 6 px `surface-page` edge, overlapping by 24, initial 38/900 |
| Circles | a 140 `honey` circle at the top left and a 160 `sage` circle at the bottom right, each partly outside the block |
| Avatars | three 58 member-colour discs with a 3 px `surface-soft` edge, overlapping by 14, initial 22/900 ink |

## Rules

- Decoration only: hidden from screen readers. The initials are sample data, not real people.
