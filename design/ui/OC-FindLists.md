# OC-FindLists: find lists to follow, one kind at a time (binding)

For spec 119. Designed on the claude.ai canvas "Our Cocon — Share and find lists", page "Find lists, one kind at a time" (https://claude.ai/artifact/EzbftFfKYQyA1mVJK4o3Uq), from main @ c555698d; checked again against main @ 1e194fa. When this doc and a screen source disagree, this doc wins. When either disagrees with an existing component's behaviour, the component wins: keep it and tell Gabriel. It replaces the Lists to follow page and its ways in from `OC-RecipeLists.md`; the rest of that doc stands.

## Screen sources

| Source | Shows |
| --- | --- |
| `OC-FindListsRow` | Lists tab, changed part: the row under the lists, for each filter (tap the chips) |
| `OC-FindListsAsk` · `OC-FindListsAsk-Medium` | the question: sheet · popover from 600 |
| `OC-FindRecipeLists` · `OC-FindRecipeLists-Wide` | recipe lists · with a list open, from 960 |
| `OC-FindMovieLists` · `OC-FindMovieLists-Medium` | movie lists · two columns |
| `OC-FindWishLists` | wish lists, with nothing for the season |
| `OC-ListNewFollowKind` | New list, changed part: the follow row |

**Placeholders, keep the app's real version**: tab bar, rail, TopBar, sheet and popover chrome, `ListRow`, `ListCard`, the open list at the right of `-Wide`, photos (tiles with a letter), sample names and numbers, the grey area behind the sheet.

## Design system check (main @ 1e194fa)

- **Existing, unchanged**: BottomSheet (`kind="menu"`, anchored to the row), ListGroup, ListRow (leading `list`, chevron), SearchField, ListCard, TopBarHeading, Lead, SplitView.
- **Existing, changed**: `FollowLists` (no chips, copy by kind), the dashed row in `ListsScreen` (copy by filter, hidden on Notes), the follow row in `NewListSheet` (copy by kind).
- **New**: none.
- **Drift, code wins**: in the app, New list's follow row reads "Recipes, movies, wish lists…" for every kind; earlier drawings had an example. 119 replaces both.
- **Name check**: no existing route, component, string or event uses `FindLists`, or `question` as a `from`.

## Copy

New strings, in English, French and Spanish (`translate` skill). Unused ones go (`kinds`, `kindsLabel`, the general title, introduction and placeholders).

| Where | Recipes | Movies | Wishes |
| --- | --- | --- | --- |
| Row in the question: title | Recipes | Movies & series | Wish lists |
| Row in the question: hint | Weeknight dinners, lunchboxes | Ghibli, Christmas, Oscar winners | First flat, new baby, camping |
| Lists tab row, filtered | Find recipe lists to follow | Find movie lists to follow | Find wish lists to follow |
| Its hint | Weeknight dinners, lunchboxes… | Ghibli, Christmas, Oscar winners… | First flat, new baby, camping… |
| New list row (same hint) | Or follow a recipe list | Or follow a movie list | Or follow a wish list |
| Page title | Recipe lists to follow | Movie lists to follow | Wish lists to follow |
| Introduction | Recipes from other families. Follow a list to have them in your Recipes, or copy it and make it yours. | Films and series from other families and Trakt. Follow a list to keep it in your Lists, or copy it and make it yours. | Ideas from other families. Follow a list to keep it in your Lists, or copy it and make it yours. |
| Search placeholder | Search “lunchbox” or “Christmas” | Search “Ghibli” or “road trip” | Search “new baby” or “camping” |
| Footer | Lists made by Cocon families. | Lists made by Cocon families and by Trakt members. | Lists made by Cocon families. |

- Lists tab row on All and Shared: "Find lists to follow", "Recipes, movies, wish lists…", as today.
- The question: "What are you looking for?", Close.
- The search field's screen-reader name is the page title's: "Search recipe lists to follow", and so on.
- Messages: see the spec.

## Layout

- **Row on the Lists tab**: as today (64 high, dashed, honey search icon). Still hidden while searching the family's lists.
- **The question**: sheet title 22/900 with Close; one white group of three `ListRow`s with the kind's icon tile and a chevron, in the order Recipes, Movies & series, Wish lists. No button. Popover: `theme.layout.popover` wide, under the row, above it when there's no room.
- **The page**: Back, title 28/900, introduction, search, "For the season" (sideways on the phone), "Popular this week", footer, then the hidden-lists line when there is one. Nothing takes the chips' place.
- **Expanded**: the 440 column has Back and the title on one line, search, then the lists; no introduction, as today.

## As built (119, 2026-12-30)

Built as drawn. What the sources don't show, or showed otherwise:

- **Corrected in the sources**: movie cards name only Trakt ("Les Martin · 14 titles", not "Les Martin · Cocon · 14 titles", as since 115); the back button is read "Back", since the page doesn't always go back to Lists.
- **The row** is a link when it opens a page, and a button that says whether the question is open when it asks. The page opens once the sheet has gone.
- **The question from 600** has the popover's own arrow and no ✕, like every menu: a tap outside or Escape closes it.
- **Beside an open list from 960**, the search field has the same placeholder as the page.
- **A list opened by its address** goes back to its kind's page when there's nothing behind it. From 960 its kind's lists show beside it once the kind is known; a list that can't be loaded shows alone, with Back.
- **More recipes** keeps "No lists match “{q}”.", now its own string (`moreRecipes.noLists`).
- **Strings**: `strings.lists.follow` › `findKind`, `findKindHint`, `orFollow`, `ask`, `title`, `intro`, `searchLabel`, `searchPlaceholder`, `footer`, `noResults`, `empty`, each by kind.
