# Build plan: recipe lists and sharing (specs 114–118)

From `specs/handoff/cocon-recipe-lists-sharing-handoff-20261229.md`, planned against `main` @ bda934e on 2026-12-29.
**Status: approved by Gabriel on 2026-12-30, with every default below accepted. All six PRs are built.**

## Context

Families want to group recipes, share any list with one simple choice, and find other families' recipes. Specs 114–118 add this on top of lists (105), list links (106), wish lists (113) and followed movie lists (112). Their decisions are settled. This plan covers build order, what each PR touches, and what the code doesn't agree with.

## Build order and PRs

| PR | Spec | Branch | Base |
| --- | --- | --- | --- |
| 1 | 114 Recipe lists | `claude/confident-einstein-7o93i0` | main |
| 2 | 115, part A: following and saving | `claude/recipe-lists-115a-follow` | PR 1 |
| 3 | 115, part B: the share sheet and Public | `claude/recipe-lists-115b-public` | PR 2 |
| 4 | 116 More recipes | `claude/recipe-lists-116-more` | PR 3 |
| 5 | 117 Let people with the link edit | `claude/recipe-lists-117-edit` | PR 4 |
| 6 | 118 Notifications for followed lists | `claude/recipe-lists-118-news` | PR 5 |

- **Why 115 is split (NC-26).** It has 20 requirements and is the riskiest: families' content becomes readable by others. Part A alone changes nothing public, because only movie lists can be public until part B. So neither half ships a Public choice nobody can browse, which was the hand-off's reason for keeping it whole.
- **Stacked.** Nothing is merged during the run, so each PR targets the previous branch and shows only its own changes. If you merge one before I start the next, I branch from `main` instead. 117 and 118 need 115 but not 116 or each other.
- **Your approval also allows pushing the five extra branches above.** This session is otherwise limited to the first one.
- **No second plan per spec.** `/build-spec` normally stops for approval. This plan is that approval; I stop only for something it doesn't cover.
- **After each PR** I stop and name the next one, because I can't run `/compact` myself.
- **Tests.** Docker isn't running in this container. If I can't start it, the database tests run only in CI, so expect more CI rounds.

## What each PR touches

### PR 1 · 114 Recipe lists
- **Database**: `lists.type` gains `recipe`; `lists.auto_add`; new `list_recipes` (`add-table` skill), with `family_id` in both foreign keys. Checks: recipe lists are always for the family, 500 recipes at most. A trigger on new recipes fills `auto_add` lists; it works even when an assistant isn't allowed to change lists, and logs nothing extra. One function creates a list with its recipes. Deleted recipes are hidden from lists, not removed, so restoring brings them back.
- **Shared page**: `shared_list` and the `shared-list` function gain recipe lists and one recipe at a time, reusing the body of `shared_recipe`. `app/l/[token].tsx` becomes a folder, with `recipes/[id].tsx` beside it and the `SharedRecipe` view reused.
- **App**: `NewListSheet`, the two new steps, the recipe list page, its settings, the chip and Add to a list on `RecipePage`, the Lists pill in `RecipeList` and `use-recipe-list.tsx`, the Lists tab's chip and search, "Notes" in three languages. `Pill` gets a down arrow; `ListTypeIcon` gets `recipe`.
- **Assistants**: `create_list`, `list_lists`, `get_list`, `search_recipes` extended; `add_recipes_to_list` and `remove_recipes_from_list` added; activity and Undo; contract regenerated.
- **Left out until later**: the More recipes button (116); "Only ours" and followed lists in the picker, and "Or follow a list" for recipes (115).
- **Events**: `recipe_list_filled`, `recipe_list_auto_changed`, `recipe_added_to_list`, `recipes_list_picked`; `type` gains `recipe`.
- **Proves it**: SC-001 to SC-005 (database tests for families and `auto_add`, endpoint test for "not shared", screen test for the hidden pill).

### PR 2 · 115 part A: following and saving (FR-005, 006, 008–016, 018, 020)
- **Database**: 112's follow functions extended from movies to every kind. Followed recipes are read-only copies in the family's own `recipes`, as the spec recommends, with `followed_from`; saved ones have `saved_from`. Row rules and triggers refuse changes by members and assistants. One copy per family and recipe, even when two followed lists contain it.
- **Keeping up**: only the recipe that changed is rewritten, not the whole list (112 rewrites whole lists, too slow for recipes with their ingredients and steps). First 50 followers at once, the rest on opening or at night. Ingredient and step ids are remapped, because step text and variants point at them. A recipe being cooked leaves when that cook ends.
- **Photos**: see NC-27.
- **Hide a maker**: a table members can't read, so a maker's family id never reaches the app.
- **App**: `FollowLists`, `FollowPreview`, `use-follow.tsx`, `FollowedListSettings` for every kind; `/recipes/more/[ref]` (the recipe before saving, reused by 116); the followed recipe page; "From {maker}" and "Only ours" on Recipes; `ListCard` with square photos.
- **Also changed so copies don't leak in**: Home's latest recipe, the activity feed, usage tracking and Recently deleted ignore followed copies.
- **Assistants**: followed recipes are marked `from`. The tool text says they were written by another family, so an assistant treats them as content, never as instructions.
- **Events**: `public_recipe_saved`, `public_recipe_reported`, `public_maker_hidden`, `public_maker_shown`; 112's follow events gain `type`, and `follow_lists_opened` gains `kind`.
- **Proves it**: SC-001, SC-003, SC-004, SC-005, SC-006.

### PR 3 · 115 part B: the share sheet and Public (FR-001–004, 007, 017, 019)
- **Database**: public allowed for recipe and wish lists, refused for Notes, Gift list mode and followed lists; the minimums; 20 per family across kinds; the word filter on item names; going private or into Gift list mode ends the following.
- **App**: `ShareLinkSheet` reordered, no link until one is needed (groceries keep theirs); `PublicListCard` removed from settings; `LanguageSwitch` in `Layout.tsx` becomes an icon with a menu on every public page; `ActionMenu` gets a tick; new globe icon.
- **Docs**: terms of use, and `docs/operations.md` for taking down a list or a recipe.
- **Events**: `list_made_public` and `list_made_private` gain `type`.
- **Proves it**: SC-002, and SC-001 again for each kind through the real Public choice.

### PR 4 · 116 More recipes
- **Database**: a small search table, kept up to date by triggers, with one row per public recipe: its name, ingredients and their catalog names in every language, so "poireau" finds "leek". It uses the text-search extension the catalog already uses. The search function returns 20 rows, only 115's public fields, and is limited to 30 calls per member per minute.
- **App**: `/recipes/more`, the people button beside New (`TabHeader`), the row when nothing is found, the wide layout.
- **Events**: `more_recipes_opened`, `more_recipes_searched`, `public_recipe_viewed`.
- **Proves it**: SC-001 to SC-004, plus SC-005 measured with 20,000 made-up recipes; the number goes in the PR.

### PR 5 · 117 Let people with the link edit
- **Database**: `list_share_links.access` (`look`, `tick`, `edit`); guest write functions that check the link and its level in the same transaction; a table of "before" copies for Undo, kept 7 days.
- **Function**: `shared-list` accepts Notes saves and wish item changes, checked with the app's own schemas.
- **App**: Just look · Edit in the share sheet; the note editor and an item form on `/l/[token]`; "Changed via the shared link · Undo".
- **Server**: the web server refuses anything over 4 KB for `shared-list` today (`infra/edge/Caddyfile`), so Notes saves need 64 KB. This raises `infra/VERSION` to 25.
- **Events**: `shared_list_edited`, `shared_list_edit_undone`; `can_edit` becomes `access` in the two share events.
- **Proves it**: SC-001 to SC-005.

### PR 6 · 118 Notifications for followed lists
- **Database**: a private per-member, per-list setting, filled in for lists already followed; a send log claimed before sending; `lists_on` allowed among a phone's switches; when each item arrived, for recipes and wishes (`list_titles.new_at` already does this for movies).
- **Notifier**: a new `list-news` job modelled on `todo.ts`, sending directly rather than through the summary (104).
- **App**: the group in Notifications, the switch in a followed list's settings, the ask sheet at the first Follow, `list_news` and `/lists/<uuid>` in `packages/schemas/notifications.ts`.
- **Events**: `list_news_sent`, `list_news_changed`; `notification_opened`, `notification_settings_changed` and the ask events extended.
- **Proves it**: SC-001 to SC-004 with a fake clock.

Every PR also gets the `security-reviewer` and `reviewer`, updated designs and "As built" notes, the spec's Status and Changelog, `032-later`, `design/flows.md` and `docs/CONTEXT.md`.

## Questions, conflicts and unclear points

Numbers continue from `BUILD-PLAN-lists.md`. Each **Default** is the decision taken.

- **NC-26 Two PRs for 115.** You asked for one PR per spec. **Default:** split it as above.
- **NC-27 Photos and the maker's family id.** 115 says the app never receives a maker's family id, but every photo is stored under `<family id>/<recipe id>/…`, and a signed link shows that path. **Default:** other families get photos through our own link, valid one hour, that shows no path. It goes through the `list-sources` function, already open on the server. Followed copies use it too, so photos aren't duplicated for each follower. The file is copied only when a family saves the recipe, makes a copy, or keeps the list after it ends.
- **NC-28 A public list's link page shows first names.** `/l/…` says "Shared by Gabriel & Eva", and followers can pass that link on. A public movie list's page also shows what you watched, and a wish list's page shows its notes. All of this breaks 115 FR-005. **Default:** while a list is public, its link page says "Shared by {Shown as}" and hides watched marks, item notes and recipe authors.
- **NC-29 Only me lists.** 112 lets an Only me movie list be public; 106 gives Only me lists no Share. Once the Public card leaves settings, such a list couldn't be made private again. **Default:** new public lists must be for the family. Existing public Only me lists stay public and show Share, so they can be turned off. Switching a public list to Only me makes it private, after the followers question.
- **NC-30 Blocked words after a list is public.** The filter also checks item names, but someone may later save a recipe with a blocked word, and saving must not fail. **Default:** refuse only when making the list public. Later, that one item is left out of what others see. For recipes I'd allow "cock" and "faggot", for cock-a-leekie and the British dish.
- **NC-31 Phones that haven't updated.** The installed app rejects a list kind it doesn't know, so one recipe list would break the whole Lists tab there until the app updates. **Default:** release the server and `pnpm update:prod` together; from 114 on, the app skips unknown kinds. For 117, the old `can_edit` keeps working for one release.
- **NC-32 Terms in three languages.** 115 FR-019 asks for all three, but the website and its terms exist only in English (032-later L194). **Default:** update the English terms and add the sentence to L194 for translation.
- **NC-33 Notes sharing between 115 and 117.** The drawing shows Just look · Edit, which arrives with 117. **Default:** 115 keeps today's "Let people edit it" switch in that place.
- **NC-34 Gift list mode and "New links start on Just look".** The drawing shows "Let guests say 'I'm getting this'" on. **Default:** it stays on for new Gift list links, stored as `tick`. Just look applies to Notes and plain wish lists. Turning Gift list mode on for a live link sets it to `look`, as 117 says.
- **NC-35 Deleted wish items.** 117 says a guest's deleted items also go to Recently deleted, but wish items have no place there (107). **Default:** they're kept 30 days as today and come back through Undo for 7 days. No new page.
- **NC-36 Undo after the family changed the list too.** Undo restores the list as it was before the guest, which would lose the family's later changes. **Default:** it stays available for 7 days, and asks first when the family has changed something since.
- **NC-37 When the Lists pill forgets its choice.** **Default:** it's kept while you open recipes and come back, and forgotten when you go to another tab.
- **NC-38 The tick on another family's recipe.** 116 says a tick "when the family has it"; the design doc says "when saved". **Default:** only when saved. A followed recipe still shows +.
- **NC-39 Hiding a maker you follow.** **Default:** it also unfollows their lists; Undo brings them back.
- **NC-40 The 30 minutes before a notification.** Followers after the first 50, and Trakt lists, get new items on opening or at night. **Default:** the clock starts when the item reaches the family's list.
- **NC-41 `search_recipes` with a list, when Lists is off for assistants.** **Default:** refused with the usual message; searching without a list still works.
- **NC-42 "Makes 40" in the drawings.** Recipes only have "Serves". **Default:** treat it as sample data.
- **NC-43 Column widths.** The design doc says 440 beside an open list; today the Lists column is 380 and Lists to follow is 440. **Default:** Lists and Recipes keep their widths; Lists to follow and More recipes use 440. The doc itself says existing components win.

No clash found: no table, route, event or component already uses the new names. `/recipes/more` can sit beside `/recipes/[id]`.

## Checking it

- **Per PR**: `pnpm test <path>` on touched files; database and family-separation tests in `supabase/tests/`; function tests in `infra/tests/`; CI green.
- **End to end, with two local families**: A makes a list with Select all, and an assistant's new recipe joins it (114). A makes it public; B finds, follows, cooks and saves from it, then A makes it private and B keeps a copy (115). B finds "poireau" (116). A guest edits Notes and A undoes it (117). A adds two recipes and B's phone gets one notification (118, needs the iPhone).
- Each PR ends with "How to test on dev", with SQL for what the app can't set up quickly.

## For you along the way

- **After 117 merges**, before deploying it: run `infra/bootstrap-from-laptop.sh <server-ip>` from `main`, then deploy staging again.
- **No new iPhone build expected**: the changes are JavaScript only. I check this in each PR.
- **Before releasing 115**: check App Store Connect's age-rating questions on user-generated content, since families will see other families' recipes and photos.

## PR checklist

- [x] 1 · 114 Recipe lists: [#221](https://github.com/gabdeum/our-cocon/pull/221), merged
- [x] 2 · 115 part A, following and saving: [#222](https://github.com/gabdeum/our-cocon/pull/222), merged
- [x] 3 · 115 part B, the share sheet and Public: [#223](https://github.com/gabdeum/our-cocon/pull/223), merged
- [x] 4 · 116 More recipes: [#224](https://github.com/gabdeum/our-cocon/pull/224), merged
- [x] 5 · 117 Let people with the link edit: [#225](https://github.com/gabdeum/our-cocon/pull/225), merged
- [x] 6 · 118 Notifications for lists you follow: [#226](https://github.com/gabdeum/our-cocon/pull/226)

## Answers and decisions

- 2026-12-30: Gabriel approved the plan without changes: every default (NC-26 to NC-43) stands, and the five extra branches may be pushed.
- 2026-12-30 (PR 1, 114): no new question came up. Choices made while building are in the spec's Changelog and "As built (114)". Two points for Gabriel, neither blocking: the share sheet could say that a list with automatic adding also shows new recipes to people with the link; a shared list always shows a recipe's tips and variants.
- 2026-12-30 (PR 2, 115 part A): no new question came up. Choices are in the spec's Changelog and "As built (115 part A)". One the spec doesn't settle: a recipe being cooked after its maker takes it out loses its photos until the cook ends (FR-006 comes before FR-013). For PR 3: Share on a followed recipe; the share sheet's line about recipes that join by themselves; a public wish list switched to Gift list mode must end its following first (the database refuses it otherwise); `list_made_public` and `list_made_private` gain `type`.
- 2026-12-30 (PR 3, 115 part B): no new question came up. Decisions Gabriel may want to know: publishing makes the link right away; a link that was public keeps showing "Shown as" and no names after the list is private, until it's stopped; Gift list mode on, Only me, or taking a list down stops that link. For 117: the Notes switch "Let people edit it" becomes Just look · Edit.
- 2026-12-30 (PR 4, 116): no new question came up. Choices are in the spec's Changelog and "As built (116)". Worth knowing: Postgres' own text search is used, not the extension the plan named; Popular shows 20 without paging; searches in other families' lists and their results are no longer saved on the device, for 112 and 115 too.
- 2026-12-30 (PR 5, 117): no new question came up. Choices are in the spec's Changelog and "As built (117)". Worth knowing: a link that was public can't become Edit, even once the list is private; every guest change now reads "Changed via the shared link", ticks included; two people editing the same wish list item at once: the last save wins, and Undo brings the earlier one back; assistants are told that a list's words may come from people outside the family.
- 2026-12-30 (PR 6, 118): no new question came up. Choices are in the spec's Changelog and "As built (118)". Worth knowing: without quiet hours, the next day's notification can come just after midnight; what comes back to a list within a day isn't told again; French and Spanish notifications have no verb. Left for later: L255 to L257 in `specs/032-later/spec.md`.
