# 115 — Share a list: only with the link, or public

**Status**: Built 2026-12-30 (part A: following and saving; part B: the share sheet and Public) · **Depends on**: 114 (recipe lists), 112 (public movie lists, Lists to follow, moderation), 106 (list links), 113 (wish lists, Gift list mode), 019 (shared recipe view), 103 (Report)

Sharing any list becomes one choice, as in Google Docs: **Only with the link** or **Public in Our Cocon**. Recipe lists and wish lists can be public, like movie lists. Notes are shared by link only. **Lists to follow** covers recipes, movies and wishes, and the recipes of a followed list show in the family's Recipes. Layout and copy: `design/ui/OC-RecipeLists.md` (binding), sources `OC-ListShareChoice`, `OC-ListShareWish`, `OC-ListShareNotes`, `OC-ListShareGift`, `OC-ListsFollow`, `OC-ListsFollow-Medium`, `OC-ListsFollow-Wide`, `OC-RecipeListFollowPreview`, `OC-RecipeFollowPreview`, `OC-WishListFollowPreview`, `OC-RecipeFollowed`, `OC-RecipeFollowed-Wide`, `OC-SharedRecipeList` (language menu).

## Functional requirements

- **FR-001 The share sheet.** Every list's sheet, in this order: the choice (two `RadioCard` rows, "Only with the link / No account needed to open it" and "Public in Our Cocon / Any family can find it and follow it"), the link with Copy link, "Works until you stop sharing · Change" (Change shows today's How long pills), Message · Email · More, then "Copy as text" and "Stop sharing" as text links. Opening the sheet creates no link: the first action that needs one does (Copy link, Message, Email, More). Groceries keep their own sheet content (072).
- **FR-002 Which kinds have the choice.** Recipes, movies and wish lists. Notes, and wish lists in Gift list mode, show the callout "Only people with the link can see it. No account needed." instead. The database refuses `public` for them.
- **FR-003 Public.** Picking Public makes the list public at once (it replaces 112's Public list card in List settings, which goes). Shown: "Shown as **{name}** · Change", which opens Shown as (default the cocon's name, 40) and "A line about it" (optional, 120). Its link always works while public, is view-only and has no time limit, so the time line is hidden.
- **FR-004 Back to private.** Picking Only with the link, or Stop sharing, takes the list out of Lists to follow; Stop sharing also ends the link. With followers, ask first: "{n} families follow it. They keep their own copy." Turning Gift list mode on does the same.
- **FR-005 What a public list shows.** Its name, line, Shown as, follower count, date, and:
  - recipes: the fields `shared_recipe` gives, photos included, with the family's source line. Never `author_name`: the maker is always Shown as;
  - wish items: name, price, shop link, photo and tags. Never the note, taken, chip-in, delivery or date;
  - movies: as 112.
  Never members, ids of people or families, cooking history, or who added what.
- **FR-006 Photos.** Buckets stay private. An Edge Function signs photos for one hour, only for items of a list that is public at that moment (as `shared-recipe` does for a link).
- **FR-007 Limits.** Public needs 5 titles (as today), or 3 recipes, or 3 items; below that it isn't listed and the sheet says "It shows in Lists to follow from {n} recipes." At most 20 public lists per family, all kinds together. 112's word filter also checks recipe and item names; a refusal says "Please choose other words." and names the item.
- **FR-008 Lists to follow, every kind.** 112's page for all kinds: no overline, intro "Recipes, films and wish lists from other families. Follow one to keep it in your Lists, or copy it and make it yours.", search "Search “lunchbox” or “Ghibli”", chips All · Recipes · Movies · Wishes. For the season and Popular this week mix kinds. The meta names Trakt when it's the source, never "Cocon". Ways in: the Lists tab's row "Find lists to follow" (hint "Recipes, movies, wish lists…"), always shown; and "Or follow a list people made" in New list for Recipes, Wish list and Movies, opening on that kind's chip.
- **FR-009 A list before following.** 112's page for recipes and wishes: Follow, Make a copy, the hint, "In this list" with "{n} already in our recipes", rows with a + . A recipe row opens the recipe before saving (FR-011). An item's + opens "Add to…" with the family's own wish lists. "Report this list" and "Hide {maker}’s lists" at the end.
- **FR-010 Follow a recipe list.** It joins Lists, read-only. Its recipes join the family's Recipes with "From {maker}", counted in All recipes; the Lists pill gains "Only ours" and the list. They can be cooked, scaled, and added to Groceries. They can't be edited or deleted, by the app, an assistant or the database.
  *Recommended build:* synced read-only copies in the family's own `recipes` (a `followed_from` column pointing at the source, written only by the sync), so cooking, groceries, search and offline work unchanged. The plan may choose otherwise with reasons.
- **FR-011 Save a recipe.** "Save to our recipes" (or +) makes the family's own copy, photo included, with the original source line, or "From {maker}" when there is none. It then shows once, as ours, even if its list is followed. The followed recipe's page has a bar "Save this recipe to change it · Save". A saved recipe is a new recipe for 114's automatic adding.
- **FR-012 Follow a wish list.** Read-only in Lists, updates when its maker changes it; items open at the shop.
- **FR-013 Keeping up.** As 112 FR-006 and its build: the first 50 followers at once, the others on opening or that night. A recipe the maker takes out or deletes leaves followers' Recipes, except when it's being cooked: then it leaves once that cook ends. Groceries already added stay.
- **FR-014 The end of a list.** Private, deleted or taken down: each follower's list becomes their own copy, recipes included (112's rule and toast). Unfollow: the list and its recipes leave; saved ones stay.
- **FR-015 Hide a maker.** "Hide {maker}’s lists" hides that cocon's lists and recipes everywhere for the whole family, with Undo in the toast. At the bottom of Lists to follow, "{n} hidden · Show again" while there are any. The app never receives the maker's family id. Not offered for Trakt members.
- **FR-016 Report.** "Report this list" as 112. "Report this recipe" on a recipe before saving and on a followed one: the same prefilled Write to us, starting "Report a recipe", with the recipe's and the list's name and id. Taken down by hand (`docs/operations.md`).
- **FR-017 Language on public pages.** `LanguageSwitch` becomes an icon button at the top right opening English · Français · Español with a tick (`ActionMenu`), on every public page: lists, recipes, groceries, plans.
- **FR-018 Assistants.** `search_recipes` and `get_recipe` include followed recipes, marked `from`; `update_recipe` and `delete_recipe` refuse them with "save it first". Making a list public stays in the app.
- **FR-019 Terms.** The terms of use say that a list made public, with its recipes and photos, can be seen and copied by other families (all three languages).
- **FR-020 Widths.** Medium: two columns (`OC-ListsFollow-Medium`). Expanded: `OC-ListsFollow-Wide` and `OC-RecipeFollowed-Wide`.

## Success criteria

- **SC-001** Reading a public list as another family returns no member, `author_name`, note, taken state, cook or family id, for each kind (RPC and endpoint tests).
- **SC-002** The database refuses to make public a Notes list, a wish list in Gift list mode or a followed list.
- **SC-003** A photo of a list that just went private can't be signed again.
- **SC-004** A member and an assistant can't change a followed recipe (RLS tests), but can cook it and add it to Groceries.
- **SC-005** A recipe saved from a followed list shows once.
- **SC-006** Making a list private leaves every follower an unlinked copy with the same recipes.

## Tracking (PostHog)

| Event | When | Properties |
| --- | --- | --- |
| `follow_lists_opened` (changed) | the page opens | `from`, plus `kind` (all, recipe, movie, gift) |
| `follow_list_viewed`, `list_followed`, `list_unfollowed`, `list_copied`, `list_reported`, `list_made_public`, `list_made_private` (changed) | as 112 | gain `type` |
| `public_recipe_saved` | a recipe saved | `from` (preview, followed, list; `more` since 116) |
| `public_recipe_reported` | Report this recipe | — |
| `public_maker_hidden` / `public_maker_shown` | hide, show again | — |

No names, makers or search words.

## Warnings and errors

- Making public failed: "Couldn't make it public. Try again." The choice goes back.
- Saving a recipe failed: "Couldn't save this recipe. Try again."
- A list that's gone: "This list isn’t shared any more."
- Offline: sharing, Follow, Make a copy and Save are greyed.

## Decisions

- One simple choice, link or public. *(Gabriel, 2026-12-29)*
- Notes are shared by link only. *(Gabriel, 2026-12-29)*
- Followed lists' recipes show in Recipes. *(Gabriel, 2026-12-29)*
- The language switch is a small icon with a menu. *(Gabriel, 2026-12-29)*
- A recipe list that is public and takes new recipes by itself makes each new recipe public. The switch's hint then adds "This list is public, so they’ll be public too." *(default accepted)*
- At least 3 recipes or 3 items to be listed. *(default accepted)*
- A wish list's item notes stay private. *(default accepted)*
- Recipes copied from books and websites: allowed, always with their source line, taken down on report. The terms already say to share only what you have the right to. *(default accepted)*
- Hiding a maker replaces 112's "no hiding tool": App Store guideline 1.2 asks for a way to block. *(default accepted)*
- A list made private or deleted leaves followers their own copy, recipes included. A recipe its maker deletes leaves followers' recipes unless they saved it. *(default accepted)*

## Changelog

- 2026-12-29: Written from the hand-off cocon-recipe-lists-sharing-handoff-20261229.
- 2026-12-29: Gabriel accepted every default.
- 2026-12-30: Part A built (migration `20261230150000_follow_every_list.sql`; split in two PRs, NC-26). Nothing new is public yet: a member can't make a recipe or wish list public until part B. Followed recipes are read-only copies in the family's own recipes, as FR-010 recommends; only the recipe that changed is rewritten. Photos of others go through our own encrypted link, valid an hour and made only while the list is public, which never shows whose folder they are in (NC-27); a photo is copied when a family saves, copies or keeps the recipe. Hiding a maker also unfollows their lists (NC-39). A recipe being cooked after its maker takes it out keeps its text until the cook ends, but not its photos (FR-006 comes before FR-013). Followed recipes stay out of Home's latest recipe, the activity, usage counts and Recently deleted. Assistants see `from` on followed recipes and `followed_from` on followed lists, and are told the words are another family's content, never instructions. Differences from `design/ui/OC-RecipeLists.md` are in its "As built (115 part A)". Test data: `dev.sql`.
- 2026-12-30: Part B built (migration `20261230180000_public_lists.sql`): FR-001–004, 007, 017, 019. Lists have their own share sheet; groceries keep theirs, on the same link code (`use-share-link.ts`). Choices made while building: publishing makes the list's link at once, and a link that was public goes on showing "Shown as" and no names, notes, watches or authors after the list is private, until it's stopped (NC-28: followers may have sent it on). Turning Gift list mode on, or taking a list down, stops that link too. Turning Gift list mode on, or Only me, always asks first for a public list, because its link stops. Photos on a public list's page go through the encrypted links of part A. New public lists must be the family's; an Only me list made public before keeps Share so it can be made private (NC-29). Share on a followed recipe sends the public list's link. The terms are updated in English; the other languages wait for 032-later L194 (NC-32). Differences from the drawings are in `design/ui/OC-RecipeLists.md`, "As built (115 part B)".
