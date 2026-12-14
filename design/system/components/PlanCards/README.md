# PlanCards

The Plan page's two cards (spec 102, `design/ui/OC-MenuSettings.md` › Plan): `PlanStatusCard` says the family's plan, `PriceCard` sells the subscription.

## Specs

| Component | Spec |
| --- | --- |
| `PlanStatusCard` | Radius 22, padding 16 18, gap 6. Title 20/900 over the body 15/700, both in the tone's text colour. In free time a bar 8 tall (radius 4; ink on 12 % ink) 6 under the body, then "12 days left" 13/800. |
| `PriceCard` | White, radius 28, padding 22 20, gap 16. The price 40/900 (letter-spacing -1) beside "per month for the whole family" 16/700 ink-muted, baseline-aligned, 8 apart; while the price loads, the loading words in its place. The benefits: rows 40 tall, a 32 sage IconTile and 16/700 text, 12 apart, rows 6 apart. Then its children: Subscribe (ink, `lg`), the note, Restore purchases. |

## Variants and states

| `tone` | Fill | Text | Use |
| --- | --- | --- | --- |
| `honey` | honey | ink | Free time (with `progress`) |
| `sage` | sage | olive-deep | Subscribed, both subscribed, a free plan |
| `warn` | warn-soft | warn | Free period ended, a failed renewal |

`PriceCard` with `price={null}`: loading (the words say so; the screen disables Subscribe until the price shows).

## Rules

- One status card per Plan page, first under the scope tag.
- The bar is drawn only (hidden from screen readers): the words under it say the same.
- The status title is a level-2 heading; the price row is a polite live region, so the loaded price is read.
- Beside the Menu pane from 960, the price card sits to the right of the status card (OC-MenuSplit-Plan).
