# 111 — Lists in AI assistants (MCP tools)

**Status**: Built 2026-12-21 · **Depends on**: 105–109, 024 + 025 (AI permissions, connections), 026 (AI activity and undo), 055 (assistants estimate instead of asking), 073 (note format), 107 FR-004/FR-010 (`gift-preview`), 109 FR-002 (`titles`)

Read and write tools so a member's AI assistant (Claude, ChatGPT…) can work with the family's lists: keep classic lists, find gifts and bulk-add them to a gift list, recommend or compare gifts from what's listed, and add movies and series and recommend from what the family watched. Tool text stays English (CLAUDE.md).

## Functional requirements

- **FR-001 Permission.** New column `ai_permissions.lists boolean not null default true` (`add-table` skill), shown on AI assistants as "Lists: read and change" (en/fr/es). Off: every tool here answers that the member turned Lists off for assistants.
- **FR-002 What an assistant can see.** Exactly what the member sees in the app: family lists, plus their own Only me lists. Never: guest names, contacts, messages, tracking or chip-in details while Surprise mode hides them (108 FR-009), share-link tokens, payment handles (107 FR-008), delivery address or phone.
- **FR-003 `list_lists`.** All lists with id, type, name, visibility, a one-line summary (as the Lists tab detail line), pinned for this member, and the app link. Optional `type` and `query` (the 105 search, inside lists too).
- **FR-004 Classic lists: `get_list`, `create_list`, `update_list`.** The body is a **note**, exactly like Plan and To-do notes: the same Markdown (headings, lists, checklists, links, tables, alignment) validated and normalised with `@cocon/schemas/notes` and `notes-markdown`, and the same note guidance text the event and reminder tools use (one shared description fragment, not a copy). Whatever notes gain later (for example diagrams) reaches lists through that one format. `update_list` takes `name?`, `body?` (whole note) or `append?` (lines added to the list's only checklist, or at the end when there are none or several), and `tick?` / `untick?` by checklist item text. Creating asks for nothing it can estimate (055): type `classic`, family visibility unless the member says it's private.
- **FR-005 Gifts: `get_gifts`, `add_gifts`, `update_gift`, `remove_gift`.** `get_gifts(list_id)` returns each gift's name, price and currency, shop name and link, note, most wanted, chip-in on, and status (`needed`, `taken`, `chipped_in` with amount so far, never who). `add_gifts(list_id, gifts[])` bulk-adds up to 50: each with a `url` (filled through `gift-preview`, the assistant's own fields win over what the page says) and/or `name`, `price`, `currency`, `note`, `most_wanted`; returns what was added and what failed and why. The first photo found on the page is used; no photo uploads. `update_gift` changes any of those fields (an assistant asked to rate items from reviews writes its summary into `note`, marked "From {assistant}:"). `remove_gift` moves it to Recently deleted. `create_list` accepts `type: "gift"` with `event_date?`.
- **FR-006 Movies: `get_titles`, `add_titles`, `mark_watched`, `remove_title`.** `get_titles(list_id)` returns each title's kind, year, genres, cast, director, overview, added by, and its watch log (dates and who). `add_titles(list_id, titles[])` bulk-adds up to 50 by `tmdb_id`, or by `title` + optional `year` and `kind`, resolved through `titles` (109 FR-002): an ambiguous match is returned as candidates, not guessed. `mark_watched(title_id, date?, who?)` logs a watch (one per title per day, 109 FR-004). `create_list` accepts `type: "movie"`.
- **FR-007 Recommendations are the assistant's job.** No recommendation or review tool: the read tools return enough (genres, cast, watch history, prices, notes, most wanted) for the assistant to recommend, and the write tools let it add what the member picks. Tool descriptions say so in one line each.
- **FR-008 Writes show where they came from.** Every write uses `source = 'mcp'` with the assistant's name, so the app shows "Added by Eva via ChatGPT" (as 109's title page does) and Recently deleted can restore removals; each call is one AI activity entry with Undo (spec 026).
- **FR-009 Contract.** Regenerate `apps/mcp/contract.json`; integration tests per tool, including Surprise mode, Only me lists, the permission off, bulk limits and the 50-item cap.

## Success criteria

- **SC-001** An assistant can add 20 gifts from 20 links to a named list in one call, and each appears with its photo, name and price.
- **SC-002** With Surprise mode on, no tool output contains a guest's name, contact or message (test greps every tool's output).
- **SC-003** A classic list written with a table and a checklist through `update_list` shows the same table and ticking checklist as the same Markdown in a Plan note.
- **SC-004** With `ai_permissions.lists` off, every tool here refuses and writes nothing.

## Tracking (PostHog)

| Event | When | Properties |
| --- | --- | --- |
| `mcp_tool_called` (existing) | each call | `tool` (new names), `ok` |
| `ai_permission_changed` (existing) | the new switch | `permission: 'lists'` |

## Warnings and errors

- Each tool's errors say what to fix, as the other MCP tools do (e.g. "No gift list named “Mamie”. These exist: …").
- `gift-preview` or `titles` unavailable: the item is returned under `failed` with the reason; the rest are added.

## Decisions

- One spec for all list tools. *(changed by Gabriel)*
- Classic list bodies are notes in the exact format of Plan and To-do notes, tables included; any future note feature applies to lists too. *(Gabriel)*
- Recommending and rating are done by the assistant from what the tools return; results go in a gift's note when asked. *(design call)*

## Changelog

- 2026-12-15: Written from the Lists design hand-off (cocon-lists-handoff-20261215), at Gabriel's request.
- 2026-12-18: Places tools removed with spec 110 (places will be their own app). *(Gabriel)*
- 2026-12-21: Built. Migration `lists_assistant_tools`: `ai_permissions.lists` (on by default) and its switch "Lists: read and change"; the assistant role reads lists without `settings`, and gifts only through `gift_statuses` (taken, or the amount chipped in so far: no guest, message, tracking or payment way) and `gift_list_dates`; `set_gift_list_date` changes only the date. Writes are logged as one activity entry per call with the list (new kinds `list_created`, `list_edited`, `gifts_added`, `gift_edited`, `gift_removed`, `titles_added`, `title_watched`, `title_removed`), Only me lists' entries show only to their owner, and Undo restores only the columns the member may change. Deviations: a gift's photo is stored only when the shop serves a JPEG (the server doesn't resize: 032-later L248); `list_id` also takes a list's exact name; no tool deletes a watch, and undoing `mark_watched` removes the watch for good (Gabriel: watches have no Recently deleted, for assistants too; was L243); activity rows for lists don't open the list (no row opens anything yet, L251); the assistant changes no gift list setting but the date. No new events (`mcp_tool_called`, `ai_permission_changed` with `lists`).
- 2026-12-24: Changed by spec 113. `tag_gifts`; `tags` on `get_gifts`, `add_gifts` and `update_gift`; `gift_mode` on `create_list` and `get_gifts`; the tools say "wish list" and "items".
