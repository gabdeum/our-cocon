# HomeCard

Home's white card (OC-HomeV2, spec 096): Today's plans, My to-dos and Latest activity. A 36 icon tile and the title, the rows, then a "See all …" row. Nothing else in the header: no toggle, no "+".

## Specs

| Part | Spec |
| --- | --- |
| Card | `surface-card`, radius 26, padding 14 16 2; a region named by its title |
| Header | `IconTile` `sm` (36, radius 12, 20 icon ink), gap 10, title 20/900 on one line ("…"), padding-bottom 8 |
| Tile tone | `honey` (plans, calendar icon), `sage` (to-dos, todo icon), `stone` (activity, pulse icon) |
| Rows | 48 min, padding 2 0, a 1.5 `line` divider between rows: `EventListRow size="home"`, `ReminderRow size="home"`, `ActivityRow compact` |
| Footer (`HomeCardFooter`) | border-top 1.5 `line`, min 48, "See all …" 15/800 on one line, then `chevron-right` 18; the whole row is a link |
| Empty (`HomeCardEmpty`) | 16/800 ("Nothing planned today."), then 14/700 `ink-muted` ("Next up: …"); both wrap; padding 6 0 12 |

**Surface** (`HomeCardSurface`): the same white card without header or footer, where the title is above it: the calendar's day sheet and panel (OC-CalMonth.md › Day sheet).

## States

Footer: pressed `surface-card-pressed`, focus ring.

## Rules

- Long text (spec 096 FR-016): the title and "See all …" end with "…"; empty lines wrap.
- The header says what the card is; the tile is decorative.
