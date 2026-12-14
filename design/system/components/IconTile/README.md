# IconTile

A small square with one icon that leads a card and says what kind of thing the card is: a version (sage, swap icon) or an option (honey, plus icon) in the Variants list on recipe settings (OC-RecipeSettings, spec 017). With letters instead of an icon, it leads an assistant's row in Settings › AI assistants (OC-Connect, spec 025).

## Specs

| Part | Spec |
| --- | --- |
| Shape | 40 × 40, radius 12, never shrinks. `xs` 32 × 32 radius 12 (the Menu pane's rows, spec 101); `sm` 36 × 36 radius 12 (the Menu's settings rows, OC-Menu); `lg` 44 × 44 radius 14 with a 24 px icon (AppTile); `xl` a 72 circle with a 34 px icon, above a sheet's title (OC-NotifAsk's honey bell, spec 046) |
| Fill | `--sage` or `--honey`; Menu rows and app tiles `--soft` (`card`, white, on the Menu pane's selected row, spec 101); Home v2's Latest activity `--stone` (spec 096); assistants: `--peach` (Claude), `--sage` (ChatGPT), `--soft` (surface-soft, Gemini) |
| Icon | 20 px (`icon-sm`), ink |
| Letters | instead of the icon: 16/900 ink, one or two letters ("C", "Ge") |
| Round | `round`: a circle of the same size instead of the rounded square. The Founders' circle invite's 40 discs (spec 080): sage with the icon in `olive-deep` (`iconColor`), honey and soft with ink |
| Layout | first in a card's row, gap 12 to the text, aligned to the top |

## States

None: it isn't tappable. The card it leads is the tap target.

## Rules

- Decorative: hidden from screen readers; the card's label says the same thing in words.
- Tone has a meaning (sage = a version you pick, honey = an option you add). Never decorative colour.
