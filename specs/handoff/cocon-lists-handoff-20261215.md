# Hand-off: Lists

> **2026-12-18:** Places (spec 110) was dropped after this hand-off: places and trips will be their own app, later. The build order is now 105→109, then 111 (`specs/BUILD-PLAN-lists.md`). Lines below that mention 110 or Places are history.

`cocon-lists-handoff-20261215` · branch `claude/project-thread-rqhktl` · design canvas "Our Cocon — Lists, final" (claude.ai artifact), drawn from main @ 5eafbb7

A **Lists** tab (replacing Groceries in the phone's tab bar; both tabs from 600) holds every list the family keeps: Groceries (unchanged, pinned first), classic lists (a Markdown note with checklists), gift lists with a public page where guests take a gift or chip in, Movies & series with a Watched button, and Places (photos and places on one map, with trips). Any list can be shared by link.

## What's inside

| File | What it is |
| --- | --- |
| `specs/105-lists-tab-and-classic-lists/spec.md` | Lists data, the tab at every width, row ⋮ menu, New list, List settings, Recently deleted, classic lists |
| `specs/106-share-a-list/spec.md` | Share links for lists, the share sheet, `shared-list` endpoint, `/l/[token]` shell, classic list public view |
| `specs/107-gift-lists/spec.md` | Gifts, Add a gift from a link (`gift-preview`), photo pick, gift list settings, ways to chip in |
| `specs/108-gift-guest-page/spec.md` | The guest page and sheet: getting a gift, chipping in, notes after the event |
| `specs/109-movies-and-series/spec.md` | Movies & series via TMDB, Watched eye and log, filters, trailer |
| `specs/110-places/spec.md` | Places map and place search from Apple (MapKit on iPhone, MapKit JS on the web), photos with EXIF, trips, shared views |
| `specs/111-lists-assistant-tools/spec.md` | MCP tools: read and write classic lists (same note format as Plans and To-dos), bulk-add and read gifts, titles and places; no photos |
| `design/ui/OC-Lists.md` | Binding layout, copy and states for all six, the screen source list and the design system check |
| `design/screens/OC-List*.dc.html`, `OC-Gift*.dc.html`, `OC-Movie*.dc.html`, `OC-Place*.dc.html` | 39 new sources (none overwritten) |

`specs/README.md` (build order rows 103–109, changelog), `design/flows.md` (new "Lists" section, Groceries route) are updated.

## Why seven specs

Each ships alone as one reviewable PR, in build order. 105 is the foundation (table, tab, screens) and already useful on its own. 106 adds a public endpoint and page, which needs its own security review. 107 and 108 split gifts along the family/guest seam: 107 adds a server that fetches outside pages, 108 a public write path with races to handle. 109 and 110 each bring a third-party service (TMDB; Apple Maps) and 110 a native module that needs a new iPhone build. 111 adds every list's assistant tools in one place once all types exist. **Phasing**: 105 → 108 make a complete release; then 110 (new iPhone build), 111, and 109 last, once TMDB has answered.

## Design system check

- Existing, unchanged: TopBar, BottomSheet (`menu` and `flow`), ListRow (⋮ action as on grocery rows), Button, Dialog, Toast with Undo, Switch, SegmentedControl, Pill, TextField, LinkField, ShareTile, Callout, PhotoField/PhotoCrop, NoteText, NoteFormattingToolbar, NotesField, PublicScreen, IconButton.
- Existing, changed: tab bar and rail (Lists replaces Groceries), the grocery share sheet generalised to lists, Groceries as a pushed screen.
- New: `ListTypeIcon`, `GiftCard`, `ChipInWayRow`, `AmountPills`, `WatchedButton`, `MapView` (Apple map wrapper and pins), `PhotoStrip`.
- Drift settled (code wins): the 1 Dec canvas's tab order, 44 px three-action headers, raw Markdown box, full-screen share page and pill search are replaced by the code's patterns. The canvas's first ⋮ dropdown became the menu sheet (Gabriel).
- Name clashes: none. New tables `lists`, `list_pins`, `list_share_links`, `gifts`, `gift_claims`, `gift_chip_ins`, `list_titles`, `title_watches`, `place_trips`, `place_photos`, `places`; buckets `gift-photos`, `place-photos`; Edge Functions `shared-list`, `gift-preview`, `titles`, `places-search`; routes `/lists…`, `/l/[token]`. None exist today.

## Decisions (confirmed with Gabriel, 2026-12-15 and 16)

| # | Decision | |
| --- | --- | --- |
| 1 | Phones: Lists replaces the Groceries tab (Groceries inside Lists and in Menu › Apps). From 600: both tabs | chosen by Gabriel |
| 2 | Anyone in the family changes a family list's settings; Only me lists, their creator | default accepted |
| 3 | Assistant tools for lists in spec 111, built last; same note format as Plans and To-dos; Places without photos | changed by Gabriel |
| 4 | Lists' share links default to Until I stop | default accepted |
| 5 | Shared classic list: read, and tick when editing is on | default accepted |
| 6 | Optional event date on gift lists | default accepted |
| 7 | Surprise mode on by default | default accepted |
| 8 | Our own server reads shop pages | default accepted |
| 9 | Currency from the shop page | default accepted |
| 10 | Guest name optional, asked at the end | default accepted |
| 11 | No event date → the family sees guest notes right away | default accepted |
| 12 | No free TMDB key in a paid app; ask TMDB for a small-app price; 109 built last, after their answer; else TVmaze + Wikidata | changed by Gabriel |
| 13 | A series is one title | default accepted |
| 14 | Apple map on iPhone and web behind one `MapView` (Google inside it for a future Android app); new iPhone build | changed by Gabriel |
| 15 | Apple Maps Server API for place search | default accepted |
| 16 | Photos 2 048 px, EXIF stripped, date and place kept in the database | default accepted |

## For Gabriel (Claude Code will remind you at the right spec)

- **107**: nothing to set up. `gift-preview` and `shared-list` touch share links and a public endpoint: Claude Code runs the security review.
- **109**: send the drafted email to TMDB and wait for their answer before building. If you take the licence, create an API key and add it as the Supabase secret `TMDB_API_KEY` (a "secret" is a password the server keeps; the app never sees it).
- **110**: in your Apple developer account, create a Maps ID and a private key (MapKit JS for the web map, Apple Maps Server API for search), and add them as Supabase secrets; Claude Code will walk you through it. 110 adds native code, so it ships in a new App Store build (`pnpm release:ios`), not an update.

## Closing the loop (for every spec)

Once a spec is built: update its `design/screens` and `design/ui` files to match what shipped, set the spec's Status to Built, and mark replaced sources as retired in `design/flows.md` (105 hides the Groceries tab below 600).

## Claude Code prompt

```
Build the Lists hand-off: specs 105–111 (see specs/handoff/cocon-lists-handoff-20261215.md).
Decisions in the specs are already confirmed; don't reopen them.

1. Read the hand-off note, the specs and design/ui/OC-Lists.md.
2. Plan in plan mode against the code as it is now:
   - one PR per spec in build order (or say why you'd group/split differently), what each touches, what it depends on;
   - any new question, conflict, duplicate or unclear point against existing code, tables, routes or components, marked [NEEDS CLARIFICATION] with your proposed default;
   - write the plan to specs/BUILD-PLAN-lists.md with a PR checklist.
   Stop and wait for my answers and approval. No code before I accept.
3. Once I accept, update the plan with my answers, then build one PR at a time, in order:
   a. branch from main (or from the previous PR's branch if it depends on unmerged work; say so in the PR);
   b. build with /build-spec <number>, run tests and lint;
   c. push, open the PR with a summary, the spec number and what I should check, and keep fixing until CI is green;
   d. tick it off in the build plan with the PR link and any decisions made;
   e. /compact before the next PR, then carry on from the build plan. If you can't run /compact yourself, stop, tell me the next PR, and I'll run it and say "continue".
4. Stop and ask if a PR needs a decision the plan didn't cover. Don't merge anything.
5. After each spec: update its design/screens and design/ui files to match what was built, set its Status to Built, and mark replaced sources as retired in design/flows.md.
6. Build 110 before 109. Stop before 110 to remind me it needs a new iPhone build, and before 109 until I tell you TMDB's answer.
```
