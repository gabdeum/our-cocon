# PosterTile

A title in the poster grid of a list to follow, from 960 only (spec 112, `design/ui/OC-MovieListsFollow.md`). Narrower screens use rows.

## Specs

- Poster 2:3, radius 10, as wide as its column (6 columns, 16 apart; fewer when the panel is under 640). Without one: the title's first letter on `surface-soft`.
- A white round button, 36 with a 44 touch area, 6 from the bottom right corner: `plus`.
- Title 14/800 (2 lines), year 12/700 `ink-muted`.
- Offline: the button at 50% opacity, not pressable.

## Rules

- The button is the tile's only action, named "Add {title} to one of your lists".
- The poster is decorative: the title under it says what it is.
