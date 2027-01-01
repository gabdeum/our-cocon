# 120 — Shared lists in your cocon, movie and recipe lists edited by link

**Status**: Built · **Depends on**: 117 (edit by link), 115 (share sheet), 114 (recipe lists), 109 (movies), 106 (list links)

Movie and recipe lists can be shared to edit, like Notes and wish lists. Whoever opens any shared list can add it to their own cocon, and put their own recipes on a recipe list that is shared to edit. Layout and copy: `design/ui/OC-RecipeLists.md` › As built (120); sources `OC-SharedRecipeEdit`, `OC-SharedMovieEdit`, `OC-ListsSharedWithUs`.

## Functional requirements

- **FR-001 Add to your cocon.** The page of every list shared by link (Notes, wishes, movies, recipes) has "Add to your cocon". Signed out, or without a cocon yet, it's kept through signing in and setting up, then done. The list then opens in the app. The family's own list opens as itself. At most 100 per family. Every member sees it.
- **FR-002 Shared with us.** Lists shows them in their own group, "Shared by {names}", found by search and by the kind chips. It's the same list, read live, never a copy: it opens with what the link allows at that moment, and leaves the tab once the link stops or expires.
- **FR-003 Leaving.** The bin on the list takes it off this cocon, after a confirmation. The list, and the recipes put on it, stay with its family.
- **FR-004 Edit for movies and recipes.** "What they can do: Just look · Edit" shows for movie and recipe lists too, only with the link, never on a public list or one that was public. Each row has a ⋮ that opens the menu sheet with "Remove from the list", then Undo. With a movie list, anyone with the link searches the film database and adds titles, without an account. Nothing but the list changes: a recipe taken off stays in its family's recipes.
- **FR-005 Their own recipes.** From a cocon that added the list, "Add your recipes" on the list, and "Add to a list" on a recipe, put the cocon's own recipes on it (not ones it follows). They stay theirs: the list's family gets a read-only copy, "From {cocon}", that follows its maker's changes and can be saved to change it. Its maker can take it back while the list is in their cocon, even on Just look, and the list's family can't undo that; the list's family can take it off. A list another cocon's recipes are on shows them to anyone with the link; they never appear on a public list.
- **FR-006 Undo for the family.** 117 FR-005 covers both kinds: "Changed via the shared link · Undo" for 7 days.
- **FR-007 Safety.** Every write checks the link and what it allows in the same transaction. Film details come from our server, never from the guest, at most 300 searches and additions an hour per link. 117's limits stay. The list's family is never sent who in the other cocon made a change; its copy of a recipe keeps the original's id, which opens nothing. A recipe the family saved and changed is never put back on the list by its maker: the list gets a fresh copy.

## Success criteria

- **SC-001** Any shared list opens from the Lists tab of the cocon that added it.
- **SC-002** Back on Just look, every write is refused at once, from the app too, except a cocon taking back its own recipe; Stop sharing takes the list off every cocon.
- **SC-003** A guest with Edit adds and removes a title, and removes a recipe; the family undoes it.
- **SC-004** A recipe another cocon put on a list changes when its maker changes it, and the list's family can't change or delete the original.

## Tracking (PostHog)

| Event | When | Properties |
| --- | --- | --- |
| `shared_list_joined` | Add to your cocon | `type` |
| `shared_list_left` | taken off the cocon | `type` |
| `shared_list_recipes_added` | own recipes put on a shared list | `count`, `from` (list, recipe) |
| `shared_list_edited`, `shared_list_edit_undone` (changed) | as 117 | `type` also movie, recipe |

## Warnings and errors

- Already 100: "Your cocon already has 100 shared lists. Remove one first."
- The link stopped while it's open: "This list is no longer shared."
- List full, too many changes, offline: as 117.

## Decisions

- Every shared list can be added to your cocon, and recipes are added from your own cocon. *(Gabriel, 2027-01-01)*
- Removing is in a ⋮ menu on the row, not an X; it opens the app's menu sheet, not a dropdown. *(Gabriel, 2027-01-01)*
- Without an account, people can take recipes off but not add any: a recipe needs a cocon to belong to. *(default)*
- A recipe put on a list stays there when its cocon leaves the list. *(default)*

- Once the link stops, recipes already put on the list stay there, still following their maker. Deleting the recipe takes it off. *(default; 032, L261)*

## Changelog

- 2027-01-01: Written and built from Gabriel's request.
  - **Adding and leaving** aren't in the activity feed; the database keeps who did it and when. Added again, a list knows the cocon as before (a gift it took is still its own).
  - **Links open on the web**: on an iPhone the list is added in the browser, then shows in the app.
  - **Assistants** don't read lists shared with the cocon yet (032, L258).
