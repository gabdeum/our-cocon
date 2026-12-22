# Build plan: Lists (specs 105–111)

From the hand-off `specs/handoff/cocon-lists-handoff-20261215.md`, planned against `main` @ 5ea684e on 2026-12-15.
**Status: approved by Gabriel on 2026-12-16, with every default below accepted.** Building in order.

## Build order and PRs

One PR per spec. Nothing gets merged during the run, so the PRs are **stacked**: each branches from the previous PR's branch and its PR targets that branch, so its diff shows only its own spec (GitHub retargets it to `main` when the one below merges). CI runs on every push and every PR, whatever the base. Each PR says what it's stacked on.

Order: **105 → 106 → 107 → 108 → 109 → 111** (changed 2026-12-18: Places, spec 110, was dropped, and Movies comes before the assistant tools). 105–108 make a complete release on their own (JS only: an EAS update is enough).

| # | Spec | Branch (base) | Stops before it |
| --- | --- | --- | --- |
| 1 | 105 Lists tab and classic lists | `claude/awesome-heisenberg-gzytw2` (main) | — |
| 2 | 106 Share a list by link | `claude/lists-106-share` (main: 105 was merged first) | — |
| 3 | 107 Gift lists | `claude/lists-107-gifts` (2) | — |
| 4 | 108 Gift guest page | `claude/lists-108-gift-guests` (3) | — |
| 5 | 109 Movies & series | `claude/lists-109-movies` (main) | — (TMDB free key for now, 2026-12-19) |
| 6 | 111 Lists assistant tools (classic, gifts, movies) | `claude/lists-111-mcp` (5) | — |

After each PR (step 3e): I can't run `/compact` myself, so I'll stop, name the next PR, and wait for you to run it and say "continue".

## What each PR touches

### 1 · 105 Lists tab and classic lists
- **Database** (`add-table` skill): `lists` (live, `visibility` family/private; RLS: private → `created_by` only), `list_pins` (per member; `groceries` key, missing row = pinned), `member_list_settings` (NC-6). A `can_see_list(list_id)` SQL function that every later child table's RLS reuses. Tick RPC `set_list_body(list, from, to)`: compare-and-set like `set_event_notes`, so two ticks at once never wipe each other. Recently deleted: lists join it (`lib/recently-deleted.ts`, `RecentlyDeleted.tsx`, `scripts/purge-deleted.ts`, 30-day restore rule as recipes).
- **Schemas**: `packages/schemas/lists.ts` (List, ListType, per-type `settings` Zod, `LIST_BODY_MAX` 20 000 with the note parser reused, NC-8); analytics events `list_created`, `list_opened`, `list_searched`, `list_pinned`, `list_unpinned`, `list_edited`, `list_item_added`, `list_deleted`, `list_restored`.
- **Data**: `packages/data/lists.ts` (reads, writes, search over names + bodies + grocery item names with `search.ts` normalisation; later specs add their fields).
- **Navigation**: `lib/navigation.ts` (Lists tab; Groceries hidden from the compact tab bar, NC-1), `AppTabBar` (Lists selected while on Groceries on compact), `NavRail` items (Groceries then Lists), `lib/apps.ts` (Lists tile after Groceries), Menu detail "{n} lists".
- **Screens**: `app/(tabs)/lists.tsx`, `app/lists/[id].tsx`, `app/lists/new.tsx` (sheet), `app/lists/[id]/settings.tsx` (sheet); `components/lists/*` (Lists screen, row ⋮ menu sheet, classic list page, editor, bottom bar). Wide: Lists column + list beside it with the existing `SplitView` (as `RecipeWithList`). Groceries gets "Back to Lists" on compact.
- **New component**: `ListTypeIcon` (`add-component`). Everything else reuses `ListRow`, `BottomSheet`, `NoteText`, `NotesField`, `NoteFormattingToolbar`, `Dialog`, `Toast`.
- **Copy**: `strings/en|fr|es.ts` (`translate`).
- **Design/docs**: `TabBar.md`, `design/flows.md` (Groceries tab retired below 600), `design/ui/OC-Lists.md`, the 105 sources, `docs/CONTEXT.md`.
- **Tests**: RLS (private list invisible to others, SC-002), tick compare-and-set, search inside bodies (SC-003), long-press vs tap (SC-005), restore with pins (SC-006), Groceries reachable from every old entry point (SC-001).

### 2 · 106 Share a list by link
- **Database**: `list_share_links` (from `grocery_share_links`: token by the database, one active link per list and per trip, stop one-way, 8-day cap; `share_list(...)` RPC), `list_share_guests` (NC-4), service-role RPCs for the public reads and ticks, 120 writes/link/hour. Switching a list to Only me stops its link (trigger).
- **Edge Function** `shared-list` (handler/index split like `shared-groceries`, with handler tests per type; SC-002).
- **App**: `ShareGroceriesSheet` generalised into one share sheet (Groceries keeps Today; lists default Until I stop; type switch); `/l/[token]` public page on `PublicScreen`, classic public view; realtime pings `list-share:<token>` + 15 s refetch; Share row/button shown on family lists.
- **Universal Links**: NC-3.
- **Events**: `list_share_created`, `list_share_changed`, `list_share_stopped`, `list_shared_opened` (server).
- **Security review** (public endpoint, share links).

### 3 · 107 Gift lists
- **Database**: `gifts` (+ `family_id`, RLS through `can_see_list`), bucket `gift-photos` (family-scoped like recipe photos), `GiftListSettings` Zod.
- **Edge Function** `gift-preview`: https only, port 443, DNS checked against private/loopback/link-local ranges on every redirect (max 3), 5 s, 2 MB, 30 calls/member/hour, JSON-LD → Open Graph → `<title>`. Tests for SC-002.
- **Schemas**: `chipInLink(way, …)` and the payment apps list, unit-tested (SC-004).
- **App**: gift list page (Boxes/List, filters, Surprise callout), Add/Edit a gift (link paste, photo strip, options card, note), Gift list settings (Date, layout, Surprise, chip-in, delivery), Ways to chip in + app picker. New components `GiftCard`, `ChipInWayRow`, `PhotoStrip`. "Taken" states read 108's views once they exist (nothing is taken before 108).
- **Events**: `gift_added`, `gift_preview_failed`, `gift_list_settings_changed`, `chip_in_way_added`, `chip_in_way_removed`.
- **Security review** (server fetching outside pages).

### 4 · 108 Gift guest page
- **Database**: `gift_claims`, `gift_chip_ins` (written only through `shared-list`), member views that hide names/contacts/messages while Surprise hides them, constraints for one active claim per gift and no claim with chip-ins (race test SC-001), 1-hour holds released on read, per-guest limits.
- **Endpoint**: gift ops in `shared-list` (claim, confirm, release, chip in, tell).
- **App**: guest page and the `OC-GiftGive` sheet (every kind/step/mode), new `AmountPills`; family side "Free this gift" / "Remove this part".
- **Events** (server): `gift_claimed`, `gift_claim_confirmed`, `gift_claim_released`, `gift_chip_in_sent`, `gift_tell_sent`.
- **Security review** (public writes).

### 5 · 109 Movies & series (TMDB free key for now)
- `list_titles`, `title_watches`; Edge Function `titles` (TMDB, or Trakt if TMDB declines the licence); list page, title page, filters, `WatchedButton`, shared view, Help & feedback credit. Events per the spec.
- **First, drop the Places type from the code** (spec 110 was removed on 2026-12-18; places and trips will be their own app): a migration narrowing `lists.type` to `classic | gift | movie` and the `list_share_links` trigger to `movie`; `ListType`, `ListKind`, `ListFilter` in `packages/schemas/lists.ts`; `ListTypeIcon`'s `place` kind; the `place` filter in `apps/app/lib/lists.ts`; the `place` type and filter copy in `strings/en|fr|es.ts`; `TYPES` in `supabase/functions/shared-list/handler.ts`; the comments that name places or trips (`ShareListSheet`, `ShareLinkSheet`, `ListSheets.test`).

### 6 · 111 Lists assistant tools (classic, gifts, movies)
- `ai_permissions.lists` + AI assistants switch; `apps/mcp/tools/lists/`: `list_lists`, `get_list`, `create_list`, `update_list`, `get_gifts`, `add_gifts`, `update_gift`, `remove_gift`, `get_titles`, `add_titles`, `mark_watched`, `remove_title`. Note guidance shared with the event/reminder tools. AI activity + Undo (spec 026). `contract.json` regenerated (additive, no `mcp-breaking` label expected). Security review.

### 7 · 112 Public movie lists, browsing and following
- **Database**: 112 FR-001's columns on `lists`; a followed list's titles written only by the sync; one function carries a public Cocon list's changes to its followers (rows with no author, read-only families skipped); public reads only through functions that return FR-011's fields; the word filter in the database. A public list's title details come from the film database cache, never from a member's device.
- **Edge Function** `list-sources` (Trakt browse, search, preview, follow, copy, sync, publish); the daily sync runs in the nightly job; `TRAKT_CLIENT_ID` in `infra/provision.sh` (VERSION 24).
- **App**: `/lists/follow`, `/lists/follow/[source]/[ref]`, Add to a list, followed list settings, the Public list card; new components `ListCard` and `PosterTile`.
- **Security review** (public data between families, a new function with a secret).

## Questions, conflicts and unclear points

Each has the default I'll use if you just say "OK".

- **NC-1 [NEEDS CLARIFICATION] Groceries' route on phones.** 105 FR-003 says Groceries becomes a *pushed* screen `/groceries` on compact while staying a *tab* from 600. Today `/groceries` *is* the tab (`app/(tabs)/groceries.tsx`), and Expo Router can't have the same URL as both a tab and a pushed screen. **Default:** keep one route, the tab, at every width. Below 600 it's hidden from the tab bar, shows a TopBar "Back to Lists", and the tab bar highlights Lists while you're on it. Every existing `/groceries` link (Home, notifications, Menu › Apps, recipes, offline banner…) keeps working untouched (SC-001). The only visible difference from the drawing: no slide-in animation when Groceries opens from Lists on a phone.
- **NC-2 (no longer needed: 109 now comes before 111, so 111 ships the movie tools itself) 111 before 109.** 111 includes movie tools, but 109 is built after it. **Default:** 111 ships tools for classic lists, gifts and places (`create_list` without `movie`). 109's PR adds `get_titles`, `add_titles`, `mark_watched`, `remove_title` and `type: "movie"`, and both specs' changelogs say so.
- **NC-3 [NEEDS CLARIFICATION] Universal Links for `/l/*`.** 106 FR-009 says "`/l/*` opens the web page, never the iPhone app, like `/g/*`". But `/g/*` *does* open the app today: `apple-app-site-association` only excludes `/oauth/*`, `/auth/callback`, `/dev/*` and files. **Default:** follow the spec's intent for lists only: exclude `/l/*`, so a family member tapping a gift link sees the guest page in Safari like guests do, and isn't treated as a guest inside the app. `/g/*` stays as it is. This file is served by the web server, so no iPhone build (iOS refreshes it within a few days).
- **NC-4 [NEEDS CLARIFICATION] "Opened by" names vs Surprise mode.** 106 FR-003 needs somewhere to count guests, which the hand-off's table list doesn't have: I'll add `list_share_guests` (link, random guest id, first opened, name once given in 108). Conflict: the share sheet line "opened by Mamie Claire and 3 others" would show a guest's name while 108 FR-009 hides who took what under Surprise mode. A name alone doesn't say what they took, so it doesn't break the surprise. **Default:** show names as drawn, even with Surprise on.
- **NC-5 Share row before 106.** 105 FR-006 says Share is "hidden on Only me lists until 106 ships". Before 106, Share can't work on any new list. **Default:** in 105, Share shows only on Groceries; 106 turns it on for family lists; it never shows on Only me lists (106 FR-004).
- **NC-6 Where "edited a list once" is kept** (105 FR-013, per member, on every device). **Default:** a small `member_list_settings` table (one row per member, `edit_hint_done_at`), like `member_recipe_settings`.
- **NC-7 [NEEDS CLARIFICATION] Groceries from the Lists column at 600–959 vs from 960.** 105 FR-003 says opening Groceries from Lists from 600 *selects the Groceries tab*; FR-015 says from 960 it *opens in the right pane* beside the Lists column (and `OC-Lists-Wide` draws that). **Default:** 600–959 switches to the Groceries tab; from 960 it opens in the right pane, with the rail still showing Lists selected.
- **NC-8 Note length.** Lists use the exact note format of Plans and To-dos (same parser, renderer, toolbar), but their notes stop at 5 000 characters and a list body at 20 000 (105 FR-001). **Default:** same format, its own limit of 20 000.
- **NC-9 [NEEDS CLARIFICATION] "Ticked via the shared link".** 106 FR-007 puts this "in the activity line". No spec adds list changes to Home's activity feed. **Default:** it's the list's own "Edited by …" line, which reads "Ticked via the shared link · 2 min ago"; Home's activity feed gets no list entries.
- **NC-10 (dropped with 110) MapKit JS token (110).** MapKit JS needs a signed token, made with the same Apple private key as place search. The hand-off doesn't list a function for it. **Default:** a small Edge Function `mapkit-token` that signs a 30-minute token limited to our web addresses, so the private key never leaves the server.
- **NC-11 Link address.** The sheet draws `ourcocon.com/l/{token}`. Grocery links today are built with `appUrl()` (the app's host, `app.ourcocon.com/g/…`). **Default:** lists do the same (`app.ourcocon.com/l/…`). The pill shows the link the way the grocery sheet does.
- **NC-12 Child tables and privacy.** The specs list `gifts`, `list_titles`, `places`… without `family_id`. The `add-table` skill requires it, and a private list's contents must be as hidden as the list. **Default:** every child table gets `family_id`, and its RLS also checks `can_see_list(list_id)`, with a test per table that another member can't read a private list's rows.
- **NC-13 New list types before their spec ships.** 105 offers only "List"; 107 adds Gift ideas, 109 Movies & series. With one type, the New list sheet still shows the single card (as drawn, just shorter).

Spec 112 (answered 2026-12-22, see Answers and decisions):

- **NC-14 Taking a public list down.** Apple's rules for shared content ask for a way to block abusive users. **Default:** no tool, but a `public_blocked_at` column set by hand with a documented SQL script, so the family can't switch the list back on.
- **NC-15 Trakt content.** **Default:** the word filter also hides Trakt lists; adult titles are skipped.
- **NC-16 Very long lists.** **Default:** follow or copy takes the first 500 titles.
- **NC-17 Unfollow.** **Default:** no confirmation, a toast with Undo, 30 days in Recently deleted.
- **NC-18 Undoing the deletion of a public list.** **Default:** it comes back not public (its followers already have their own copies).
- **NC-19 A Trakt list that disappears.** **Default:** as a Cocon one: it becomes the family's own copy, with the same message.
- **NC-20 The "isn't shared any more" message.** **Default:** once per family, to whoever opens the list first.
- **NC-21 A followed list set to Only me.** **Default:** someone else in the family can still follow the same list.
- **NC-22 Tapping "Added".** **Default:** takes the title off again, as drawn.
- **NC-23 Our own public lists.** **Default:** left out of our Lists to follow.
- **NC-24 Languages.** **Default:** Cocon titles stay in the maker's language, Trakt titles use the language of whoever followed; the season search uses English on Trakt and all three languages for Cocon lists.
- **NC-25 Assistants.** **Default:** they read followed lists and log watches; changing the titles gets a clear refusal. No new tools.

Nothing else conflicts: no existing table, bucket, function or route uses the new names (`places` is unrelated to `founders_places`); no `032-later` task names these specs; the offline fixes in CONTEXT's "In progress" are already on `main`.

## For you along the way

- **After 109's PR merges**: run `infra/bootstrap-from-laptop.sh` and paste TMDB's free key when it asks (109 adds the prompt to `infra/provision.sh`; Gabriel emailed TMDB about a paid licence).
- **106, 107, 108, 109, 111** each get the `security-reviewer` before the PR.

## PR checklist

- [x] 1 · 105 Lists tab and classic lists: [#191](https://github.com/gabdeum/our-cocon/pull/191), CI green. Decisions made: Groceries' compact back is a round button above the title (keeps its pinned Add row); offline list ticks greyed, not queued (032-later L232); the editor opens from `?edit=settings`; Lists column 380 (`layout-panel-max`), body 720 (new token `layout-list-body`); an Only me list goes with its maker's account. Also fixed a flaky deploy test (fake password `pw` matched random temp names).
- [x] 2 · 106 Share a list by link: [#192](https://github.com/gabdeum/our-cocon/pull/192), CI green. Branched from main (105 merged as #191). Decisions made: one shared `ShareLinkSheet` for groceries and lists; new `PublicListScreen` in `packages/ui` for the public page; guest ticks go through the `shared-list` Edge Function (120 writes/link/hour, 500 guests/link and 60 new per hour, 4 KB bodies at Caddy); "Stop sharing" uses `stop_list_share` so it works while read-only (grocery still doesn't: 032-later L234); the footer with no end reads "Shared until they stop sharing"; guest ticks queued on the latest version; token stays in the GET query string like groceries. Also fixed on main: grocery *Until I stop* always failed (an undefined RPC arg was dropped).
- [x] 3 · 107 Gift lists: [#193](https://github.com/gabdeum/our-cocon/pull/193), CI green. Branched from main (106 merged as #192). Decisions made: the picked shop photo is copied when the gift is saved (gift-preview fetches its bytes, the app resizes and stores it under member RLS; 30 pages and 30 photos per member per hour); deleted gifts kept 30 days (constitution VI) with Undo in the toast, no Recently deleted page of their own; one gift per photo, nightly purge removes unused gift photos; `set_list_settings` takes only a gift list's keys (108 must check the values on the server, 032-later L239); currency from the device region (no native module); "{n} taken", the Taken tag and Still needed's filter wait for 108; the ways count is a link under the switches card; Ways to chip in is a full-screen page; the note for guests is a plain multi-line field. Infra VERSION 22 (Caddy allowlist): bootstrap after merging. DNS rebinding left for an egress firewall (032-later L236).
- [x] 4 · 108 Gift guest page: [#195](https://github.com/gabdeum/our-cocon/pull/195). Branched from main (107 merged as #193). Decisions made: the hold starts when the sheet opens on Buy it; amounts in whole units; only a browser that opened the link writes (10 claims and 10 chip-ins an hour each); "Remove this part" keeps the row; under Surprise a guest's name stays off the share sheet's "opened by"; `gift_claim_released {family}` sent by the app. Left: a script with the link within the limits (032-later L241).
- [x] 5 · 109 Movies & series: PR open, branched from main (108 merged as #195). Decisions made: watches are written only through `mark_title_watched` (family day, one a day); film details cached 7 days in `title_cache`; 300 film-database calls per member per hour; the key sealed by `provision.sh` (infra VERSION 23: bootstrap after merging); text-only TMDB credit until the logo file (032-later L242); deleting a watch is for good (L243). Places type removed.
- [x] 6 · 111 Lists assistant tools (classic, gifts, movies)
- [x] 7 · 112 Public movie lists, browsing and following: branched from main (111 merged). Decisions made: NC-14 to NC-25.

## Answers and decisions

- 2026-12-16: Gabriel accepted the plan and every default (NC-1 to NC-13) as written above.
- 2026-12-18: Gabriel dropped Places (spec 110): places and trips will be their own app, later. New order: 109 Movies & series next, then 111 with movie tools included. The `place` type still in the code is removed at the start of 109's PR.
- 2026-12-19: Gabriel: build 109 now with TMDB's free key (he emailed TMDB). Watches move to the family's title (109 FR-001) for spec 112. Spec 112 (public movie lists, browsing and following) has its own hand-off and build plan, after 111.
- 2026-12-22: Gabriel accepted the plan for 112 and every default (NC-14 to NC-25) as written above.
