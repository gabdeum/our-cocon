# 114 — Recipe lists

**Status**: Built 2026-12-30 · **Depends on**: 105 (lists), 106 (share a list by link), 111 (list tools), 013 and 051 (recipe page), 006 and 007 (Recipes tab, filters), 067 (split view)

A family groups its recipes into lists: "Weeknight dinners", "Christmas 2026", or a cookbook that holds everything. A recipe list is a fourth kind of list, for the whole family. It is made from the Lists tab, filled by choosing recipes, and can take every new recipe by itself. The Recipes tab gets one pill to show the recipes of one list. The regular kind of list is renamed **Notes**. Layout and copy: `design/ui/OC-RecipeLists.md` (binding), sources `OC-ListNewRecipes`, `OC-RecipeListChoose`, `OC-RecipeListAuto`, `OC-RecipeList`, `OC-RecipeList-Wide`, `OC-RecipeListSettings`, `OC-RecipeInLists`, `OC-RecipeAddToList`, `OC-RecipesListPill`, `OC-RecipesListPicker`, `OC-RecipesListPicked`, `OC-ListsKinds`, `OC-SharedRecipeList`.

## Functional requirements

- **FR-001 Data** (`add-table` skill). `lists.type` gains `recipe`. New family table `list_recipes` (`list_id`, `recipe_id`, both with `family_id` in the foreign key; once per list and recipe). `lists.auto_add boolean default false`, recipe lists only. A recipe list is always `visibility = 'family'` (database check). At most 500 recipes in a list. A recipe in Recently deleted leaves its lists and returns to them when restored; the list never owns the recipe, so deleting a list deletes no recipe.
- **FR-002 The regular kind is called Notes** (fr "Notes", es "Notas"). The kind's name in New list, its hint "Text, checklists and links", and the filter on the Lists tab. The tab, "List settings" and "New list" keep their names. Type `classic`, routes, events and tool names don't change.
- **FR-003 New list.** The Recipes kind, "Recipes you pick, or all of them". While it is picked, Who sees it is hidden and the button reads "Choose recipes".
- **FR-004 Choose recipes** (sheet, step 1). The family's own recipes, with search. "{n} of {total} selected" and one button: **Select all**, which reads **Deselect all** once everything is selected. While searching, it acts on the recipes shown. "Next" also works with nothing selected.
- **FR-005 New recipes** (sheet, step 2). One switch, **Add new recipes automatically**: "Every recipe you save from now on goes in this list. You can take any of them out." It starts on when everything was selected and off otherwise. "Create list" creates the list and its recipes in one call, then opens it.
- **FR-006 Automatic adding.** With `auto_add` on, a recipe the family creates joins the list in the database, whatever made it (app, assistant). Only new recipes: turning the switch on adds nothing that already exists, and restoring or editing a recipe adds nothing. A recipe taken out by hand never comes back by itself. A full list (500) stops taking recipes without failing the save.
- **FR-007 The list's page** (`/lists/[id]`, recipe). Back, Share, List settings; overline "Recipes", name, "{n} recipes"; search; `RecipeItem` rows, last added first, each opening its recipe; "Choose recipes" at the bottom opens FR-004's sheet with the current ones ticked and "Save". Empty: "No recipes in this list yet."
- **FR-008 List settings.** Name, the FR-005 switch, Delete list. No Who sees it.
- **FR-009 From a recipe.** The recipe page shows a chip after the source: "In {n} lists", or the list's name when there is one, or "Add to a list" when there is none. It opens **Add to a list**: the family's recipe lists with Add / Added (tapping Added takes it out), and "New list", which opens New list on Recipes with this recipe selected.
- **FR-010 The Lists pill on the Recipes tab.** One `Pill` with a down arrow, right after Filters, only when the family has at least one recipe list. It opens "Show recipes from": All recipes, then each list with its count. The pill then shows the list's name in honey and the heading reads "{name} · {n}" with "Open list". Search, Filters, In season and Under 30 min apply inside the chosen list. The choice is forgotten when the tab is left.
- **FR-011 Lists tab.** A Recipes filter chip; row detail "{n} recipes"; search finds recipe names inside recipe lists, as it does titles in movie lists.
- **FR-012 Shared by link.** A recipe list's link (`/l/[token]`, spec 106) shows name, count and rows; a row opens the recipe on the same page's address (`/l/[token]/recipes/[id]`) with the shared recipe view (019), never more fields than `shared_recipe` gives. Always view-only. `shared-list` checks on every read that the recipe is still in that list. Copy as text: one recipe name per line.
- **FR-013 Assistant tools** (as 111). `create_list` takes `type: "recipe"`, `recipe_ids` and `auto_add`; `list_lists` and `get_list` return recipe lists; new `add_recipes_to_list` and `remove_recipes_from_list` (up to 50); `search_recipes` takes `list_id`. Same permission (`ai_permissions.lists`), one activity entry per call with Undo, contract regenerated.
- **FR-014 Widths.** Medium: sheets are centred cards; the Recipes tab is as compact with more room. Expanded: Lists column beside the open recipe list in two columns of rows (`OC-RecipeList-Wide`).
- **FR-015 Languages.** en/fr/es. List and recipe names are never translated.

## Success criteria

- **SC-001** Select all on 47 recipes, Create list: the list has 47 recipes and the switch is on. A recipe then saved by an assistant is in the list.
- **SC-002** A recipe taken out by hand stays out after it is edited, deleted and restored.
- **SC-003** Another family can neither read nor write `list_recipes`, and a row can't join a list and a recipe of different families (RLS tests).
- **SC-004** A guest's request for a recipe that isn't in the shared list, or no longer is, answers "not shared" (endpoint test).
- **SC-005** A family with no recipe list sees no Lists pill.

## Tracking (PostHog)

| Event | When | Properties |
| --- | --- | --- |
| `list_created`, `list_opened`, `list_deleted`, `list_share_*` (existing) | as today | `type` gains `recipe`; `list_opened.from` gains `recipes` (Open list on the Recipes tab) |
| `recipe_list_filled` | Create list, or Save in Choose recipes | `count`, `all` (bool), `auto_add` (bool), `from` (new_list, list) |
| `recipe_list_auto_changed` | the switch in List settings | `on` |
| `recipe_added_to_list` | Add in Add to a list | `lists` (how many it's now in) |
| `recipes_list_picked` | a choice in the Lists pill | `choice` (all, ours, list), `from_followed` (bool) |

No list or recipe names.

## Warnings and errors

- Saving the choice failed: "Couldn't save. Try again." The ticks stay.
- Offline: creating, adding and settings are greyed, like other list writes. Reading works.
- More than 500: "A list can hold up to 500 recipes."

## Decisions

- Recipe lists are always for the whole family. *(Gabriel, 2026-12-29)*
- Choose first with Select all / Deselect all, then a setting that adds only new recipes. *(Gabriel, 2026-12-29)*
- One Lists pill beside the quick filters, hidden without lists. *(Gabriel, 2026-12-29)*
- The regular kind is called Notes. *(Gabriel, 2026-12-29)*
- The switch starts on after Select all, off otherwise. *(default accepted)*
- Select all while searching selects only what's shown. *(default accepted)*

## Changelog

- 2026-12-29: Written from the hand-off cocon-recipe-lists-sharing-handoff-20261229, canvas "Our Cocon — Share and find lists".
- 2026-12-29: Gabriel accepted every default.
- 2026-12-30: Built (migration `20261230090000_recipe_lists.sql`). Differences from the text above and `design/ui/OC-RecipeLists.md` are in its "As built (114)". Choices made on the way: `search_recipes` with a list needs the Lists permission, without one it doesn't (NC-41); a recipe that joins a list by itself has no activity entry of its own; the 500 limit counts recipes in Recently deleted too, so restoring one never goes over; `create_list` by an assistant takes up to 500 recipes, the add and remove tools 50; Save to my recipes on a shared list's recipe comes back to that page after signing in. While a page shows in a sheet, the dialog now has that page's name for screen readers (every sheet to sheet).
