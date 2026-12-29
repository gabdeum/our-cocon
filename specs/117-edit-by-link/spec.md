# 117 — Let people with the link edit

**Status**: Ready · **Depends on**: 115 (share sheet), 106 (list links), 113 (wish items), 073–075 (note editor)

A Notes list or a wish list shared by link can be edited by the people who have it, without an account. One choice in the share sheet: **Just look** or **Edit**. Layout and copy: `design/ui/OC-RecipeLists.md` (binding), sources `OC-ListShareNotes`, `OC-ListShareWish`, `OC-SharedNotesEdit`, `OC-SharedWishEdit`, `OC-ListEditedByGuest`.

## Functional requirements

- **FR-001 The choice.** "What they can do": Just look · Edit (segmented), under the link choice, for Notes and wish lists shared only with the link. It replaces "Let people edit it". Hidden for public lists, recipe lists, movies, and wish lists in Gift list mode (which keeps "Let guests say “I’m getting this”"). New links start on Just look. A change applies at once to the live link.
- **FR-002 Data.** `list_share_links.can_edit` becomes an access level: `look`, `tick`, `edit`. Existing Notes links with `can_edit` become `tick`, and gift links keep their meaning. The sheet shows a `tick` link as "They can tick boxes" with the two choices unselected until someone picks one. The database refuses `edit` where FR-001 hides it, and falls back to `look` when a list becomes public or enters Gift list mode.
- **FR-003 Notes on the shared page.** Tag "You can edit". Tick boxes, "Add to the checklist", and "Edit": the same editor as the family's, saved whole. The page sends the version it started from; if the list changed since, nothing is overwritten: "This list just changed. Copy your text, then reload."
- **FR-004 Wish lists on the shared page.** "Add an item" and tapping an item: name, price, shop link, note, tags; delete with Undo. No photo upload and no filling in from the link: those stay for the family.
- **FR-005 What the family sees.** "Changed via the shared link · 2 min ago · Undo" on the list. Undo brings back what the list was before that guest's last run of changes (changes from one browser less than 10 minutes apart), and is offered for 7 days. Deleted items also go to Recently deleted.
- **FR-006 Safety.** Every write goes through `shared-list`, checks the link and the access level in the same transaction, and validates with the app's own schemas. 106's limits stay (120 writes per link per hour, 4 KB a request) except saving a Notes body, up to 64 KB and 30 an hour. Shop links are shown as links only, never fetched for a guest. A guest can't change the list's name, settings or sharing.
- **FR-007 Live.** A guest's change shows in the app, and a family's change on the open page, as 106 FR-006.

## Success criteria

- **SC-001** With Just look, every write is refused by the database, whatever the page sends.
- **SC-002** A link made before this spec can still only tick boxes.
- **SC-003** Two people saving the same Notes list: the second is told, and nothing is lost.
- **SC-004** Undo after a guest empties a list brings back all of it.
- **SC-005** Turning Gift list mode on makes an `edit` link view-only for items at once.

## Tracking (PostHog)

| Event | When | Properties |
| --- | --- | --- |
| `list_share_created`, `list_share_changed` (changed) | as today | `can_edit` becomes `access` (look, tick, edit) |
| `shared_list_edited` (server) | a guest's change, once per guest per hour | `type`, `action` (add, edit, delete, text) |
| `shared_list_edit_undone` | Undo | `type` |

## Warnings and errors

- Edit turned off while someone types: "You can only look at this list now." Their text stays on screen to copy.
- Too many changes: "That’s a lot of changes. Try again in a while."
- Offline on the shared page: "You're offline. Your change isn't saved."

## Decisions

- One simple choice for editing. *(Gabriel, 2026-12-29)*
- Links already sent keep ticking only. *(default accepted)*
- Guests can delete items and rewrite a note; the family can undo for 7 days. *(default accepted)*

## Changelog

- 2026-12-29: Written from the hand-off cocon-recipe-lists-sharing-handoff-20261229.
- 2026-12-29: Gabriel accepted every default.
