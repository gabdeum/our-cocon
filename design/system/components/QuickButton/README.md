# QuickButton

One of Home's three glance tiles (OC-HomeV2, spec 096 FR-004): Plans, To-dos, To buy. A number and what it counts; the whole tile opens the screen behind it.

## Specs

| Part | Spec |
| --- | --- |
| Tile | radius 22, padding 12, min 82 tall, gap 8; three in a row, gap 10, equal widths |
| Fill | `honey` (plans), `sage` (to-dos), `peach` (to buy); ink text and icon |
| Icon | 22, ink |
| Number | 26/900, tabular, line-height 1; never shrinks or cuts |
| Label | 14/800, on the number's baseline 5 after it; drops under the number when it doesn't fit |

## States

Pressed: `honey-pressed` / `sage-pressed`, peach at 80 % opacity. Focus ring. Zero shows "0".

## Rules

- A link named "{number} {label}" ("2 plans").
- Replaces `StatTile` on Home; StatTile stays in the system for other uses.
