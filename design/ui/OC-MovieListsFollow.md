# OC-MovieListsFollow: lists to follow, following, public movie lists (binding)

For spec 112. Designed on the claude.ai canvas "Our Cocon — Movie lists to follow" from main @ 751edb6. When this doc and a screen source disagree, this doc wins. When either disagrees with an existing component's behaviour, the existing component wins: keep it and tell Gabriel. Tokens, type and sizes are the ones `OC-Lists.md` uses (Nunito, `bg` #FFF8E3, `ink` #2A2414, `ink-muted` #5A503A, olive #5A6820, honey #FFCF5C, soft #FFF0C9, sage #D9E3A8, cards white radius 22).

## Screen sources

| Source | Shows | FR |
| --- | --- | --- |
| `OC-MovieListsFollow.dc.html` | Lists to follow, compact: intro, search, source chips, For the season, Popular this week | 003 |
| `OC-MovieListsFollow-Medium.dc.html` | the same at 768, two columns of cards | 014 |
| `OC-MovieListsFollow-Wide.dc.html` | at 1280: list column + the open list with a poster grid | 014 |
| `OC-MovieListFollowPreview.dc.html` | a list before following (tap Follow to see the Following state) | 005 |
| `OC-MovieAddToList.dc.html` | Add a title to one of our lists (sheet) | 008 |
| `OC-MovieListFollowed.dc.html` | a followed list in our Lists | 007 |
| `OC-MovieListFollowedSettings.dc.html` | a followed list's settings (sheet) | 009 |
| `OC-MovieListSettingsPublic.dc.html` | our movie list's settings with the Public list switch | 011 |
| `OC-ListsFollowRow.dc.html` | Lists tab, changed part only: "Following" and "Public" row details, the "Find movie lists to follow" row | 004, 006, 011 |
| `OC-ListNewFollow.dc.html` | New list sheet with "Or follow a list people made" | 004 |

**New and binding**: everything inside these sources: layout, copy, states.
**Placeholders, keep the app's real version**: tab bar and rail, TopBar, BottomSheet / popover chrome, ListRow and ListGroup, `ListTypeIcon` (drawn as letters or simple icons), SegmentedControl, Switch, TextField, Button, the movie row and `WatchedButton` (from 109: `OC-Movies`), posters (drawn as coloured tiles with a letter), sample data and makers.

## Design system check (against main @ 751edb6)

- **Existing, unchanged**: TopBar (round 40 buttons), BottomSheet `kind="flow"`, ListRow / ListGroup with `selected` and check, SegmentedControl (Who sees it), Switch, TextField, Button (olive, soft, outlined danger), Toast, chips as on the Lists tab (40 high, honey when selected), section overlines (13/900 uppercase `ink-muted`).
- **From 109**: the movie row, `WatchedButton`, filters, title page.
- **New components** (use `add-component`): `ListCard` (poster fan of 3–5 posters, name 16/900, meta 13/700 `ink-muted`, optional Following tag on sage; horizontal 260 wide in For the season, full width in Popular), `PosterTile` (2:3, radius 10, a 36 round white + button bottom right; expanded grid only).
- **Changed**: New list sheet (one link card under the kinds while Movies & series is picked); Lists tab (one dashed row "Find movie lists to follow" under All lists; row detail prefixes "Following · " and "Public · "); List settings for movie lists (the Public list card under Who sees it).
- **Drift settled (code wins)**: the code's New list is a column of rows with a tick (ListGroup), not the 2×2 tiles of `OC-ListNew`; `OC-ListNewFollow` follows the code. `OC-Movies` draws chips, spec 109's old FR-003 said a segmented control: 109 now follows the chips.

## Lists to follow (FR-003)

- Overline "Movies & series", title "Lists to follow" (28/900), intro 15/600 `ink-muted`.
- Search 54, radius 16, 2 px `line-strong` border, placeholder "Search lists, like “Ghibli” or “road trip”".
- Chips "All · Cocon families · Trakt" (`aria-pressed`), one selected.
- **For the season**: horizontal scroll of `ListCard`s 260 wide, 12 apart, running off the right edge. Hidden when the month has no term.
- **Popular this week**: full-width `ListCard`s, 10 apart, with a chevron. Meta: "{maker} · Cocon · {n} titles · {n} follow" or "{maker} · Trakt · {n} titles · ♥ {likes}" (Trakt's own lists: "Trakt · {n} titles · ♥ {likes}").
- Footer 13/600 centred: "Lists made by Cocon families and by Trakt members."

## A list before following (FR-005)

- Overline "By {maker} on {Trakt|Cocon}", name 28/900, meta 14/700, the maker's line 15/600 (Trakt description, 3 lines max).
- Buttons side by side, 52 high: **Follow** (olive, plus icon) and **Make a copy** (soft, copy icon). Hint 13/600 under them.
- Following state: a sage bar "Following. It’s in your Lists." with a check and "Open".
- "In this list" overline with "{n} already in your lists" on the right; rows in one white card with 1.5 px dividers: poster 44×66 radius 8, title 16/900, line 13/600, "In {list}" 13/800 olive-dark, + button 44 round soft (`aria-label` "Add {title} to one of your lists").
- "+ {n} more" 14/800 centred; "Report this list" 14/800 underlined link-button.

## Followed list (FR-007) and its settings (FR-009)

- As the 109 list page, with only List settings on the right, overline "Following · by {maker}", line "Updates by itself · {n} new this week", the Filters button as on 109's page (ink, no count until used), no bottom Add button. Tag "New in this list" on honey; "Last watched …" on sage, as 109.
- Settings sheet: the list card (type tile, name 16/900, "Made by …" 13/700), Who sees it, a white card with **Make it ours** (copy icon, sub-line, chevron) and **See it on Trakt** (external icon; Trakt only), then **Unfollow** outlined red 54 with its hint centred.

## Add to a list (FR-008)

- Sheet header: poster 40×60, "Add {title} to…" 22/900, "{year} · {Movie|Series} · {genre}", Close.
- Rows: type tile, list name 16/800, "{n} titles" (or "Only me · {n} titles"), button 40 high: **Add** (ink) / **Added** (sage, `aria-pressed`). Then a white "New list" row with + tile and chevron; hint 13/600.

## Public list (FR-011)

> **Retired by spec 115** (2026-12-30): the card is gone; the choice is in the share sheet (`OC-RecipeLists.md` › Share sheet).

- A white card under Who sees it: "Public list" 16/800 + hint 13/600, Switch on the right (olive on). On: divider, **Shown as** (TextField 50, default the cocon's name), **A line about it** (optional), "{n} families follow it" 13/800 olive-dark.

## Ways in (FR-004)

- Lists tab: under the All lists card, a dashed 2 px `line` row, radius 22: honey 40 tile with a search icon, "Find movie lists to follow" 16/800, "Christmas, Ghibli, Oscar winners…" 13/700, chevron.
- New list: under the kinds card, a soft (#FFF0C9) row radius 18: "Or follow a list people made" 15/900, same hint, chevron. Only while Movies & series is picked.

## Width tiers

- Compact < 600: as drawn at 390.
- Medium 600–959: Lists to follow as at 768: For the season in 2 columns, Popular in 2 columns of compact rows (single poster). Sheets become centred cards (spec 065).
- Expanded ≥ 960: rail; Lists to follow as a 440 column (the open card outlined olive) beside the open list; the list's titles as a 6-column `PosterTile` grid.

## As built (112, 2026-12-22)

- Selected chips are honey and the Filters button is ink: the existing `Pill` and 109's page win.
- A list shown under For the season isn't repeated under Popular this week. Our own public lists are left out.
- Meta always names the source ("· Trakt" / "· Cocon"), at every width. A list nobody follows yet leaves out "{n} follow".
- **Unfollow** asks nothing: the list leaves, with the toast "You no longer follow {name}" and Undo. The Lists row menu of a followed list offers Pin to top, List settings and Unfollow.
- When the maker stops sharing, the list becomes the family's own and the first member who opens it reads "{name} isn’t shared any more, so it’s now your own copy." (toast).
- Tapping **Added** takes the title off again.
- **Report this list** opens Write to us on A problem, with "Report a list / List: {name} ({Trakt|Cocon} · {id}) / Reason: " and the cursor after it.
- Below 960 the followed list's page and settings use the 109 page and the 105 sheet; from 960 a list to follow opens beside the 440 column, the first one open to start with.
- The expanded grid has 6 columns from a window about 1180 wide, then 4 and 3 in a narrower panel, where 6 posters would be too small to read.
- A refused word while switching Public list on keeps Shown as and the line open, so they can be changed; saving them switches it on.
- A change reaches the first 50 families that follow a Cocon list at once, and the others when they open it or that night.
- **Help & feedback** › About adds "Trakt" and "Our Cocon uses Trakt but is not endorsed or certified by Trakt." under TMDB's credit.
