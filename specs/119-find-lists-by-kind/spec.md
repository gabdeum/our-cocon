# 119 — Find lists to follow, one kind at a time

**Status**: Built 2026-12-30 · **Depends on**: 115 (Lists to follow for every kind), 105 (Lists tab, New list), 112 (Trakt), 065 (popovers)

Lists to follow mixes recipe, movie and wish lists on one page, which feels messy. Now you say what you're looking for first, then see and search only that kind. When you've already said it (the Lists tab is filtered, or a kind is picked in New list), nothing is asked. App only: no database, server or assistant change. Layout and copy: `design/ui/OC-FindLists.md` (binding).

## Functional requirements

- **FR-001 The question.** "Find lists to follow" on the Lists tab opens a sheet, "What are you looking for?", with three rows: Recipes, Movies & series, Wish lists. A tap closes it and opens Lists to follow for that kind. From 600 it's a popover from the row (`OC-FindListsAsk`, `OC-FindListsAsk-Medium`).
- **FR-002 Already filtered.** With the Lists tab on Recipes, Movies or Wishes, the row names that kind ("Find recipe lists to follow") and opens its page directly. All and Shared ask the question. Use the filter in effect (`activeFilter`), so a filter that no longer applies counts as All (`OC-FindListsRow`).
- **FR-003 Notes.** Filtered on Notes, the row is hidden: notes are never public.
- **FR-004 New list.** The follow row names the kind picked ("Or follow a recipe list") and opens its page directly. Not for Notes, as today (`OC-ListNewFollowKind`).
- **FR-005 One kind per page.** `/lists/follow?kind=recipe|movie|gift` has a title, introduction, search placeholder, footer and messages for its kind. It loads and searches that kind only. The chips All · Recipes · Movies · Wishes are removed (`OC-FindRecipeLists`, `OC-FindMovieLists`, `OC-FindWishLists`).
- **FR-006 For the season** shows only when that kind has a seasonal list, as today.
- **FR-007 No kind in the address.** `/lists/follow` without a valid `kind` goes to `/lists`.
- **FR-008 Back** returns to where the page was opened from: the Lists tab keeps its filter. A list before following goes back to its own kind's page with the search kept. From 960, hiding a maker's lists stays on the same kind (today it goes back to every kind).
- **FR-009 Widths.** Medium: two columns (`OC-FindMovieLists-Medium`). Expanded: the column beside the open list (`OC-FindRecipeLists-Wide`), with the first list of that kind open.
- **FR-010 Unchanged.** More recipes (116), a list before following, following, copying, reporting and hiding. The `list-sources` function still accepts "all" and no kind, for phones not updated yet.

## Success criteria

- **SC-001** A page for one kind never shows or finds a list of another kind.
- **SC-002** From the Lists tab filtered on Recipes, Movies or Wishes, that kind's lists are one tap away; from All, two.
- **SC-003** Coming back to the Lists tab, the filter is as it was.
- **SC-004** The Recipes and Wishes pages never ask Trakt, and never say Trakt is down.
- **SC-005** The question works with the keyboard and a screen reader: focus enters it, and returns to the row on closing.

## Tracking (PostHog)

| Event | When | Properties |
| --- | --- | --- |
| `follow_lists_opened` (115) | a kind's page opens | `kind` (recipe, movie, gift; no longer all), `from`: `question` (new: picked in the sheet), `lists_row` (Lists tab already filtered), `new_list` |

No new event. Never the search words.

## Warnings and errors

- Nothing found: "No recipe lists match “{q}”." / "No movie lists match “{q}”." / "No wish lists match “{q}”."
- Nothing public yet: "No recipe lists yet. Make one of yours public to be the first." (movie, wish: the same with their word)
- Trakt down, Movies only: today's line.
- Loading failed, too many searches: as today.

## Decisions

- Pick the kind first, then search. *(Gabriel, 2026-12-30)*
- Filtered on a kind in Lists, looking for public lists starts on that kind. *(Gabriel, 2026-12-30)*
- On All or Shared, the row asks "What are you looking for?". *(default accepted)*
- On Notes, the row is hidden. *(default accepted)*
- New list never asks: the row follows the kind picked. *(default accepted)*
- To change kind on a page, go back and tap the row again; no switch on the page. *(default accepted)*
- The last kind isn't remembered: it asks each time unless Lists is filtered. *(default accepted)*
- Recipes opens recipe lists only; More recipes stays the place for single recipes. *(default accepted)*
- A kind with nothing public invites the family to make one of its lists public. *(default accepted)*
- A link without a kind opens the Lists tab. *(default accepted)*

## Changelog

- 2026-12-30: Written from the hand-off cocon-find-lists-by-kind-handoff-20261230.
- 2026-12-30: Gabriel accepted every default.
- 2026-12-30: Built. Choices the spec left open, and what differs:
  - `follow_lists_opened` isn't sent when the address doesn't say where the page was opened from (typed, or a list's Back to its kind's page), so `lists_row` only counts the filtered Lists tab. *(Gabriel approved it with the plan)*
  - A list before following carries its kind in its address (`?kind=`). Without it, the list's own kind is used once it has loaded; one that can't be loaded shows alone.
  - From 960, hiding a maker keeps the search too, except on a list opened by its own address or from More recipes: its kind's page then opens afresh.
  - More recipes keeps its "No lists match “{q}”." line, now its own string.
  - `list-sources` is unchanged; its tests already cover "all" and no kind (FR-010).
