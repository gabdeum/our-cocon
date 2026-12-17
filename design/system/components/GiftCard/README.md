# GiftCard

A gift on a gift list (spec 107, `design/ui/OC-Lists.md` › Gifts, `OC-Gifts`): a **box** in a grid, or a **row** in a list, as the list's "Show gifts as" setting says. The guest page (spec 108) shows the same cards.

## Specs

| Part | Box | Row |
| --- | --- | --- |
| Card | white, radius 22, clips the photo | white, radius 22, padding 10, gap 12 |
| Photo | full width, 1:1, cover | 64 × 64, radius 14, cover |
| No photo | peach fill, `gift` icon 40 (peach-ink) | peach fill, `gift` icon 24 |
| Most wanted | honey `Tag`, 8 from the photo's top left | honey `Tag` above the name |
| Name | 15/900, 2 lines | 16/900, 2 lines |
| Shop | 13/600 ink-muted, 1 line | "{price} · {shop}" 13/600 ink-muted, 1 line |
| Price | 17/900 tabular, left of the Taken tag | in the line above |
| Taken | ink `Tag` "Taken" / "Taken by Eva", bottom right | ink `Tag` at the right |
| Progress | "$45 of $180" 13/800 olive-deep under the price | same, under the line |
| Raised (108) | `RaisedBar`: 8 high, pill, surface-soft track, olive fill, under the progress (10 high in the sheet) | same |
| Footer (108) | the guest page's action, under the text, padding 12 | under the text; the photo grows to 84 × 84, radius 16 |

Grid: 2 columns below 600, 3 from 600, 4 in the expanded right pane; gap 12. Rows: gap 10.

## States

Pressed: surface-card-pressed. Focus: 3 px olive outline, offset 2. Large text: the name wraps without a line limit.

## Rules

- One link: the screen reader reads "{name}, {price}, {shop}, {Most wanted}, {Taken}, {progress}"; the photo is decorative.
- The caller formats the price and chooses the Taken words (Surprise mode shows "Taken", never who).
- With a `footer` and no `onPress` (the guest page), the card is a group, not a link: its footer button is the action.
- `GiftThumb` (56, radius 14) shows the gift at the top of the guest page's sheet.
- Tokens only; the tags are `Tag` (honey, and the `ink` tone added for Taken).
