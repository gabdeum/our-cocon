# ListTypeIcon

The tile leading a list's row in the Lists tab (spec 105, `design/ui/OC-Lists.md`): what kind of list it is, by tone and icon. Also on a deleted list in Recently deleted.

## Specs

| Kind | Tone | Icon |
| --- | --- | --- |
| `groceries` | honey | `groceries` |
| `classic` (Notes) | sage | `lists` |
| `gift` (Gift ideas, spec 107) | peach | `gift` |
| `movie` (Movies & series, spec 109) | soft | `movie` |
| `recipe` (Recipes, spec 114) | honey | `recipes` |

| Size | Spec |
| --- | --- |
| `md` | 40 × 40, radius 12, icon 22 (an `IconTile`) |
| `xs` | the IconTile's `xs` size, for small places (later specs) |

In a row: `ListRow leading={{ kind: 'list', list: 'classic' }}`.

## Rules

- Decorative: hidden from screen readers. The row says the kind in words where it matters.
- The tone says the kind, never decoration. A new list type adds one line here and in `ListTypeIcon.tsx`.
- Built on `IconTile`: no new sizes or colours.
