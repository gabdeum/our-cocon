# 116 — More recipes: search other families' recipes and lists

**Status**: Ready · **Depends on**: 115 (public recipe lists, saving a recipe, report, hide), 006 (Recipes tab)

One page, opened from Recipes, to find something new to cook: single recipes from public lists, or whole recipe lists. Layout and copy: `design/ui/OC-RecipeLists.md` (binding), sources `OC-MoreRecipes`, `OC-MoreRecipes-Search`, `OC-MoreRecipes-Lists`, `OC-MoreRecipes-Wide`, `OC-RecipesNoMatch`.

## Functional requirements

- **FR-001 Ways in.** A round button with the people icon beside New on the Recipes tab (label "More recipes, from other families"), always there. When a search in the family's recipes finds nothing, a row "Look for “{q}” in other families’ recipes" opens the page with that search.
- **FR-002 The page** (`/recipes/more`, pushed). Title "More recipes", search "Search recipes from other families", then a segmented control **Recipes · Lists**. While searching, both show their counts ("Recipes · 3", "Lists · 1"), and the search stays when switching.
- **FR-003 Recipes.** Before a search, "Popular this week": recipes saved most in 7 days, then those in the most followed lists. A row: photo, name, "{time} · Serves {n}", maker, and + (saves, 115 FR-011) or a tick when the family has it. The row opens the recipe before saving.
- **FR-004 Which recipes.** Only recipes in a public list that is listed (115 FR-007) and not hidden or taken down. One in several public lists of the same maker shows once. Never a recipe shared only by link, and never the family's own.
- **FR-005 Search.** Recipe names and ingredients, ignoring case and accents, in any language, with the catalog's names (078), so "poireau" finds a recipe that says "leek". Best name matches first. 20 at a time.
- **FR-006 Lists.** "Your lists": the family's recipe lists, followed ones included, with their ⋮ menu. "From other families": as Lists to follow with the Recipes chip. A search covers both.
- **FR-007 The recipe before saving** (`/recipes/more/[ref]`). Photo, name, description, time, maker, a chip naming its list (opens it), Servings, Ingredients and Steps, "Save to our recipes", "Or follow the list to get all its recipes", "Report this recipe". Same page as from a list (115 FR-009).
- **FR-008 Server.** A `security definer` search function that returns only 115 FR-005's fields, an opaque reference and at most 20 rows a call, limited per member per minute.
- **FR-009 Widths.** Medium: rows in two columns. Expanded: results beside the open recipe (`OC-MoreRecipes-Wide`), the first one open to start with.

## Success criteria

- **SC-001** A recipe that is only shared by link, or only in a list with fewer than 3 recipes, is never found.
- **SC-002** No result carries a family id, a member or an author's name (RPC test).
- **SC-003** Making a list private takes its recipes out of the next search.
- **SC-004** "poireau" and "leek" find the same recipe.
- **SC-005** The search answers in under 300 ms with 20,000 public recipes (measured locally).

## Tracking (PostHog)

| Event | When | Properties |
| --- | --- | --- |
| `more_recipes_opened` | the page opens | `from` (button, no_match) |
| `more_recipes_searched` | a search settles | `query_length`, `recipes`, `lists` |
| `public_recipe_viewed` | a recipe before saving opens | `from` (popular, search, list) |

Never the search words.

## Warnings and errors

- Nothing found: "No recipes match “{q}”." / "No lists match “{q}”."
- Nothing public yet: "No recipes from other families yet. Make one of your lists public to be the first."
- Loading failed: "Couldn't load recipes. Check your connection and try again."

## Decisions

- One page for single recipes and for lists. *(Gabriel, 2026-12-29)*
- Lists also shows the family's own recipe lists, so this is the way from Recipes to them. *(default accepted)*

## Changelog

- 2026-12-29: Written from the hand-off cocon-recipe-lists-sharing-handoff-20261229.
- 2026-12-29: Gabriel accepted every default.
