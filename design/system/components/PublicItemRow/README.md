# PublicItemRow

A recipe or a wish item of another family's list, before following it (spec 115, `design/ui/OC-RecipeLists.md`): its photo, name, one line about it, and a + to keep it. The family's own recipes are `RecipeItem`s, a wish list's items `GiftCard`s.

## Specs

| Look | Where | Spec |
| --- | --- | --- |
| row | a list's page below 960 | rows in one white card (radius 22, padding 0 12), a 1.5 px `line` between them; photo 56, radius 14; name 16/900, line 13/600 `ink-muted` |
| `card` | from 960, two a row, 12 apart; More recipes (116) at every width | white, radius 20, padding 10; photo 64, radius 14; name 17/900, line 14/600 `ink-muted` |

The + is the 44 round soft `IconButton`. No photo: a peach, honey or sage square with the recipe's first letter 19/900, or the gift icon.

| State | Look |
| --- | --- |
| In More recipes | who made it in the note's place: "Les Martin" |
| Saved | "In our recipes" 13/800 `olive-deep` under the line, a 44 sage disc with a tick in the +'s place |
| Open beside the list (`selected`, a card in More recipes from 960) | a 2 px olive outline |
| Offline, or being saved | the + is greyed |

## Rules

- The photo and the words are one link; the + is beside it, never inside. Its name says what it adds: "Save Gingerbread house to our recipes".
- The tick says it too: "Gingerbread house saved".
