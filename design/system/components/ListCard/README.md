# ListCard

A list someone else made, before opening it (spec 112, `design/ui/OC-MovieListsFollow.md`; every kind since 115, `design/ui/OC-RecipeLists.md`; one kind per page since 119, `design/ui/OC-FindLists.md`): its posters or photos, name, who made it and how big it is. Lists to follow only; the family's own lists are `ListRow`s.

## Specs

| Layout | Where | Spec |
| --- | --- | --- |
| `tile` | For the season | posters 52 × 78, 6 apart (4 in a 260 wide tile, 5 when it fills its column), then the name and meta; padding 14 (12 + the 2 outline) |
| `row` | Popular this week on the phone | up to 3 posters 40 × 60 fanned 17 apart, the first on top; name, meta, tag; a chevron |
| `compact` | from 600, and the column from 960 | one poster 44 × 66; name, meta, tag |

White, radius 22 (`radius-xl`). Name 16/900 (2 lines), meta 13/700 `ink-muted`, posters radius 8. Tag "Following" on sage.

`shape="square"` (115, recipes and wishes): photos instead of posters. `tile`: 58 × 58, radius 12, `besidePosters` puts them at the bottom of the posters' 78, so names line up in a row that also has posters; `row`: 48, radius 10, fanned 13 apart; `compact`: 56, radius 14.

| State | Look |
| --- | --- |
| Pressed | `surface-card-pressed` |
| Selected (open beside it) | a 2 px `olive` outline, `aria-current="page"` |
| No posters | the name's first letter on a `surface-soft` tile |

## Rules

- The whole card is one link, named "{name}, {meta}, Following". `metaLabel` replaces symbols a screen reader would misread (♥).
- The meta is "{maker} · {n} recipes · {n} follow", or "{maker} · Trakt · {n} titles · {♥ likes}": only Trakt is named (115); Trakt's own lists leave the maker out.
