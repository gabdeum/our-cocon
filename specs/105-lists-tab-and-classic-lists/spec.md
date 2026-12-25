# 105 — Lists tab and classic lists

**Status**: Built 2026-12-16 · **Depends on**: 018 (Recently deleted), 020 (Groceries), 036 (tab bar), 050 (top bar), 063–067 (tiers, rail, sheets on larger screens, list beside detail), 073–075 (note rendering, toolbar, ticking), 076 (languages)

A new **Lists** tab holds every list the family keeps: Groceries (unchanged, now opened from here) and new lists. This spec adds the lists data, the tab at every width, the row menu, New list, List settings, Recently deleted for lists, and the first type: the **classic list**, a Markdown note with checklists. Gift lists (107), Movies & series (109) and Places (110) plug into the same table and screens. Layout, copy and states: `design/ui/OC-Lists.md` (binding) and the sources it lists.

## Functional requirements

- **FR-001 Lists table.** New table `lists` (`add-table` skill: family_id, RLS, tests, types, schema in `packages/schemas`): `id`, `family_id`, `type` (`classic` | `gift` | `movie`), `name` (1–80 chars), `visibility` (`family` | `private`), `created_by`, `body` (Markdown, classic lists only, ≤ 20 000 chars), `settings jsonb` (type-specific, validated by a Zod schema per type), `edited_by`, `edited_at`, `deleted_at`, plus the usual `source` / `created_at` / `updated_at`. `private` lists are visible and writable only by `created_by` (RLS). Realtime on, like `grocery_items`.
- **FR-002 Pins.** New table `list_pins` (`member_id`, `list_key`, `pinned_at`), per member: `list_key` is a list id or the literal `groceries`. Pinned lists show in the order they were pinned. Groceries is pinned for every member by default (a missing row for `groceries` means pinned; unpinning stores `pinned_at = null`).
- **FR-003 Lists tab; Groceries keeps its tab from 600.** New tab Lists (route `/(tabs)/lists`, label "Lists", list icon). **Compact (< 600)**: Lists replaces Groceries in the tab bar: Home · Calendar · Recipes · Lists · Menu (the selected tab still 132 px), and Groceries opens from Lists as below. **From 600** (medium tab bar, expanded rail) there is room for both: Home · Calendar · Recipes · Groceries · Lists · Menu; Groceries is its own tab as today, and also pinned in Lists (opening it there selects the Groceries tab). On compact, Groceries opens as a pushed screen `/groceries` with TopBar "Back to Lists" and keeps its own Share and settings buttons; everything else on it is unchanged. Home's "To buy" row and quick button, notifications and Universal Links that opened the Groceries tab now open `/groceries` (search the code for the old tab route and update each caller). Update `TabBar.md` and `design/flows.md`. **Menu › Apps keeps Groceries** as its own tile (it opens the pushed `/groceries`) and gains a **Lists** tile after it (list icon, detail "{n} lists"), so the Apps grid becomes Calendar · To-dos · Recipes · Groceries · Lists · Timers (two rows of 3; `lib/apps.ts`).
- **FR-004 Lists screen (compact).** Per `OC-Lists`: title "Lists", olive "New" button, then sections **Pinned** and **All lists** (headings only when there are pinned lists). Each row: type icon tile (40, radius 12, the type's tone), name, a detail line from the type (classic: "3 of 7 done" or "Edited by Eva · 2 h ago" when it has no checkboxes; Groceries: its count and "Eva is shopping" when someone is), and a ⋮ button. "Only me" lists say "only you" in the detail line.
- **FR-005 Search and type chips.** From 6 lists (like Recipes): a search field "Search lists" with hint "Try “Pugh” or “tap washer”", and chips All · Lists · Gifts · Movies · Shared (a type's chip shows only when the family has one of that type; Shared = lists with an active link). Search matches list names **and what's inside** each list (classic body text, grocery item names, and the fields 107/109 add), case- and accent-insensitive. Results list each match under its list with the matched words highlighted (2 per list, then "+N more in this list"), and a line "N lists · N items match". No match: "Nothing matches “{q}”. Try another word, or clear the search." with "Clear search".
- **FR-006 Row menu.** The ⋮ (`ListRow` action, icon `more-vertical`, label "More for {name}") opens a `BottomSheet kind="menu"` (spec 065: bottom sheet below 600, popover pointing at the button from 600, the button honey while open) titled with the list's name: **Share** (opens the share sheet, 106; hidden on "Only me" lists until 106 ships), **Pin to top** / **Unpin**, **List settings**, then **Delete list** as the red `Button variant="danger"` with the trash icon. Groceries: Share and Unpin only. This is the grocery item ⋮ pattern; no new component.
- **FR-007 New list.** "New" opens a sheet per `OC-ListNew`: type cards (List "Notes, checklists and links" · Gift ideas "Paste a shop link, we fill in the rest" · Movies & series "Posters and cast added for you"; a type is offered only once its spec has shipped), Name, Who sees it (The family · Only me, hint "You can change this later in the list’s menu"), "Create list". Creating opens the new list.
- **FR-008 List settings.** Top bar of every list: Share and List settings (round IconButtons, spec 050), nothing else. List settings is a sheet per `OC-ListSettings`: "Edit the list" row (classic only, FR-012), Name, Who sees it (switching to Only me shows "Only you see it. Its share link stops working." and stops the link, 106), "Delete list" (outlined danger). Types add their own rows (107, 109, 110). Anyone in the family can change a family list's settings; an Only me list, only its creator.
- **FR-009 Delete and Recently deleted.** Delete asks with a `Dialog` ("Delete “{name}”?" / "It disappears for the whole family. You can bring it back from Recently deleted for 30 days." / "Delete list"), then a 5 s Undo toast (decision C13). Deleted lists appear in Menu › Recently deleted with their type icon and restore like recipes (spec 018); purged after 30 days with their contents and share links.
- **FR-010 Classic list page.** Per `OC-ListClassic`: TopBar (back, Share, List settings), title, "Edited by {name} · {time}" line, a progress pill "{done} of {total} done" only when the body has checkboxes, then the body rendered with `NoteText` (spec 073); tapping a checkbox ticks it and saves at once (spec 075). A plain tap anywhere else does nothing.
- **FR-011 One note format.** A classic list's body is a note in exactly the format of Plan and To-do notes (`@cocon/schemas/notes`, `notes-markdown`: headings, lists, checklists, links, tables, alignment), parsed, validated and rendered by the same code; no list-specific parser or renderer. Any later note feature (diagrams, for example) reaches lists through it.
- **FR-012 Editing a classic list.** Long-press anywhere in the text (or double-click with a mouse), or List settings › "Edit the list", opens the editor in place per `OC-ListClassicEdit`: name field, the body as `NotesField` with `NoteFormattingToolbar` and the Add a link sheet (spec 074), and a ✓ round IconButton (check icon, olive) in the top bar that saves; back with changes asks to discard (existing dirty-sheet dialog). Concurrent edits: last save wins; a save over someone else's newer edit shows the toast "Eva changed this list while you were editing. Your version is saved."
- **FR-013 Bottom bar.** When the body has **exactly one** checklist, a bottom bar "Add to the checklist" (text field + add button) appends a `- [ ] item` line to that checklist. With none or several, an "Edit the text" bar (soft honey, pencil icon) opens the editor instead. A faint hint "Press and hold the text to edit it" ("Double-click the text to edit it" with a pointer) shows at the end of the body only in the one-checklist case, until that member has edited any list once (stored per member, device-independent).
- **FR-014 Medium (600–959).** Lists screen: two columns of the same rows (`OC-Lists-Medium`). Classic list: the compact layout at full width, body capped at 720.
- **FR-015 Expanded (≥ 960).** The rail gains Lists after Groceries (FR-003). Lists column (≈ 380) beside the opened list, as Recipes does (spec 067), per `OC-Lists-Wide` and `OC-ListClassic-Wide`; Groceries opens in the right pane too.
- **FR-016 Copy and languages.** All copy in `strings/en.ts`, `fr.ts`, `es.ts` (`translate` skill). Type names: List, Gift ideas, Movies & series.

## Success criteria

- **SC-001** Every way into Groceries that existed before (tab, Home row and button, notification, link) still reaches the same grocery list.
- **SC-002** An Only me list is invisible to other members in the app, search, the MCP server and Recently deleted (RLS test).
- **SC-003** Search for a word that only appears inside a list's body finds that list and highlights the word.
- **SC-004** Ticking a checkbox on a classic list shows on another member's phone within 2 s (realtime) without opening the editor.
- **SC-005** Long-press opens the editor; a tap, a scroll or ticking a box never does.
- **SC-006** A deleted list can be restored from Recently deleted for 30 days, with its body and pins.

## Tracking (PostHog)

| Event | When | Properties |
| --- | --- | --- |
| `list_created` | Create list | `type`, `visibility` |
| `list_opened` | a list opens | `type`, `from` (tab, search, home, link) |
| `list_searched` | search settles (debounced 800 ms) | `results` (int), `filter` |
| `list_pinned` / `list_unpinned` | row menu | `type` |
| `list_edited` | ✓ saves a classic list | `from` (long_press, settings, edit_bar), `checklists` (0, 1, many) |
| `list_item_added` | "Add to the checklist" | `type` |
| `list_deleted` / `list_restored` | Delete / Restore | `type` |

No list names or contents are sent.

## Warnings and errors

- Save fails: the existing toast "Couldn't save. Try again." and the editor stays open with the text.
- Offline: lists are read-only like the rest of the app; ticking is saved when the connection is back (decision C14).
- Name empty: "Create list" stays disabled.

## Decisions

- Compact: Lists replaces the Groceries tab and Groceries is pinned first inside Lists. From 600: both tabs. *(chosen by Gabriel)*
- Groceries stays its own app in Menu › Apps, next to a new Lists tile. *(Gabriel)*
- Anyone in the family changes a family list's settings; an Only me list, only its creator. *(default accepted)*
- Assistant (MCP) tools for lists are spec 111, built last. *(changed by Gabriel)*
- A classic list is a Markdown note with the existing renderer and toolbar, not a new editor. *(design call)*
- Concurrent edits: last save wins, with a toast; no merge. *(design call)*

## Changelog

- 2026-12-15: Written from the Lists design hand-off (cocon-lists-handoff-20261215).
- 2026-12-16: Built. Tables `lists`, `list_pins`, `member_list_settings` (RLS; Only me lists seen and changed by their maker only; ticks and adds through `set_list_body`, the editor through `save_list`), the Lists tab with search inside lists, the ⋮ menu, New list, List settings, Recently deleted for lists, and the classic list page and editor. New component `ListTypeIcon`; `ListRow` gains `leading.kind: 'list'` and search `hits`. Deviations (build plan): Groceries keeps its `(tabs)` route, hidden from the bar below 600 with "Back to Lists" and Lists selected (NC-1); Share only on Groceries until 106 (NC-5); New list offers only List (NC-13). Offline, a list's boxes are greyed rather than queued (032-later L232). The Shared chip waits for 106's links. Added copy not drawn: "Only the person who made this list can make it Only me." (List settings, someone else's family list) and the list-gone state. Event enums widened: `tab_selected` and `menu_app_opened` gain `lists`, `offline_banner_shown` gains `lists` and `list`, `note_*` events gain entity `list`. `list_opened` from `link` is sent by the list page when it wasn't opened inside the app. An Only me list goes with its maker's account (any cascade order) and the nightly purge removes any left without a maker.
- 2026-12-17: Fixes after testing on the iPhone. A sheet opened from another (a list's ⋮ › Share or List settings, a grocery item's Move to… and Store size, cooking mode's options › Scale by an ingredient or the converter, the recipe's options popover) takes its place: the content changes and the height glides, with a Back button before the title that reopens the first (`openSheetFrom`, BottomSheet README › Sheet to sheet). New list: the chosen kind's olive check sits inside the row's fill (ListRow `trailing.kind: 'check'`). The classic list's editor kept closing the keyboard on a formatting button on the iPhone: `PushedScreen` now keeps taps while the keyboard is up.
- 2026-12-17: Sheet to sheet didn't work on the iPhone: each sheet was its own Modal (Share and List settings their own route), iOS can't show one while another is going, so the menu closed and a new sheet opened, and Back closed everything and left the ⋮ unable to open again. Now the page shows inside the same sheet (BottomSheet `page`; `ListSharePanel`, `ListSettingsPanel`, `GroceriesSharePanel`, `ScalePanel`, `ConvertPanel` serve both the routes and the pages), and a screen opened as a sheet closes waits for it to be gone (`onDismissed`). `openSheetFrom` is gone.
- 2026-12-17: Sheet to sheet into a page that loads first (cooking mode's options › Scale by an ingredient or the converter) dropped the sheet almost off the screen, then jumped it back up when the content came. The edge now holds still until the page shows, then glides once.
- 2026-12-17: Fixes after testing on the iPhone. A long press on a checklist item opens the editor too (the checkbox took the touch; `NoteText` passes `onLongPress` to its rows). The editor scrolls to its last line above the keyboard (`PushedScreen` adjusts for the keyboard, as FormScreen does), and a scroll after hiding the keyboard no longer brings it back. Undo and Redo on the formatting bar (spec 074). Checklist rows are closer and even (spec 075).
- 2026-12-18: Places (spec 110) removed: places and trips will be their own app, later. The `place` type is gone from the types, chips and New list. *(Gabriel)*
- 2026-12-25: On phones Groceries is laid out and behaves as every other list *(Gabriel)*: a page over Lists (it was the hidden tab, NC-1), so it slides in and swipes back; Share and Grocery settings in the top bar, where the title comes on scroll. Back goes to Lists wherever it was opened from (Home, Menu › Apps, a recipe's "See the list"). Same address, `/groceries`. Its tab from 600 is unchanged; beside the Lists column from 960 it has the lists' top bar. The add field stays pinned at the top.
