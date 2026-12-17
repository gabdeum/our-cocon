# 106 — Share a list by link

**Status**: Built 2026-12-16 · **Depends on**: 105 (lists), 072 (grocery share link, sheet and endpoint pattern), 054 (Universal Links), 063 (tiers)

Any family list can be handed to people outside the family with a link `ourcocon.com/l/<token>`, no app and no account, using the grocery share sheet (spec 072) with the list's name in its title. This spec adds the link table, the sheet for lists, the `shared-list` endpoint and the public page shell, plus the classic list's public view. Gift lists (108), Places and trips (110) and Movies (109) add their own public views on the same shell. Layout and copy: `design/ui/OC-Lists.md` § Sharing (binding), sources `OC-ListShare`, `OC-PlacesShared`, `OC-PlacesTripShared`.

## Functional requirements

- **FR-001 Link table.** New table `list_share_links` modelled on `grocery_share_links` (spec 072 FR-001): 256-bit token made by the database, `list_id`, optional `trip_id` (110: a link for one trip), `duration` (`1h` | `today` | `week` | `none`), `expires_at`, `can_edit`, stop fields, who/source fields. One active link per list (and per trip). Members can't delete links; stopping is one-way. The 8-day limit on `expires_at` is kept.
- **FR-002 Share sheet.** The list's Share (top bar or row menu) opens the spec 072 sheet (`ShareGroceriesSheet` generalised, not copied) titled "Share “{name}”" per `OC-ListShare`: How long (1 hour · Today · This week · **Until I stop**, preselected for lists), the type's permission switch (classic: "Let people edit it", hint "They can tick boxes"; gift: "Let guests say “I’m getting this”", hint "So nobody buys the same gift"; movies and places: no switch, always view-only), Create link / the link with Copy link, the status line ("Until you stop sharing · opened by Mamie Claire and 3 others"), Message · Email · More, Copy as text, Stop sharing this link.
- **FR-003 Opened by.** The status line counts distinct guests who opened the link (a random id kept in the guest's browser storage, never an IP); a guest's name appears once they've given it on a gift (108). "Not opened yet" before.
- **FR-004 Only me lists.** Share is hidden on Only me lists. Switching a shared list to Only me (105 FR-008) stops its link.
- **FR-005 Endpoint.** The public page reads and writes only through a new Edge Function `shared-list` (service role), which resolves the token on every call like `shared-groceries`: unknown, stopped or ended → "This list is no longer shared."; a write without `can_edit` is refused. It returns only what the type's public view needs (name, family display name "Gabriel & Eva", the body or items, the link's end), never member ids, emails or who did what, except as each type's spec allows.
- **FR-006 Public page shell.** Route `/l/[token]` (public, no tab bar, `PublicScreen`): a URL pill "ourcocon.com/l/…", eyebrow "Shared by {family display name}", the list's title, the type's content, footer "View only · shared until {date}" (or "Shared until you stop" wording from 072) and "Made with Our Cocon". Centred at 720 from 600 (decision 3 / spec 063). Live like 072 FR-006: content-free pings on `list-share:<token>` plus a 15 s refetch while visible.
- **FR-007 Classic list public view.** The rendered body (`NoteText`). With "Let people edit it" on, guests can tick and untick checkboxes, nothing else; ticks show to the family at once with the row "Ticked via the shared link" in the activity line. Off: read-only, tag "View only".
- **FR-008 Copy as text.** Classic: the body as plain text (checkboxes as "☐ / ☑"). Gifts: "{name} · {price} · {link}" per gift still needed. Movies: titles still to watch. Places: place names with addresses.
- **FR-009 Universal Links.** `/l/*` opens the web page, never the iPhone app (guests don't have it), like `/g/*`.
- **FR-010 Limits.** At most 120 guest writes per link per hour; the endpoint returns 429 past it.

## Success criteria

- **SC-001** A stopped, ended or Only-me link shows "This list is no longer shared." on the next read or write, including an open page.
- **SC-002** The endpoint never returns a member id, email, or another family's data (endpoint tests per type).
- **SC-003** A guest tick on a classic list shows in the app within 2 s.
- **SC-004** Two members creating a link at once get the same link.

## Tracking (PostHog)

| Event | When | Properties |
| --- | --- | --- |
| `list_share_created` | Create link | `type`, `duration`, `can_edit`, `presentation` |
| `list_share_changed` | How long or the switch changes | `type`, `duration?`, `can_edit?` |
| `list_share_stopped` | Stop sharing | `type`, `hours_active` |
| `list_shared_opened` (server) | a guest opens a link, once per guest | `type` |

## Warnings and errors

- Creating fails: the sheet's existing error toast; nothing is copied.
- Guest write refused (view only, ended): the page refetches and shows its new state.

## Decisions

- Lists default to "Until I stop"; Groceries keeps Today. *(default accepted)*
- A shared classic list: guests read it, and tick boxes when "Let people edit it" is on. *(default accepted)*
- Movies and Places links are always view-only. *(design call)*

## Changelog

- 2026-12-15: Written from the Lists design hand-off (cocon-lists-handoff-20261215).
- 2026-12-16: Built. `list_share_links` (one active link per list, stopping one-way, 8-day cap; `trip_id` waits for 110), `list_share_guests` (a random id kept by the guest's browser, NC-4), `list_share_writes` (120 guest writes per link per hour), `lists.edited_via_link` (NC-9: "Ticked via the shared link · 2 min ago" on the list's own "Edited by" line). Switching a list to Only me, or deleting it, stops its link. The `shared-list` endpoint reads a link (classic lists for now; 108–110 add their types) and saves a guest's tick: the line and the body's `version` (an md5), so a tick made on an older body never lands on the wrong line ("The list just changed. Tick again."). The grocery sheet is now `ShareLinkSheet`, used by both; lists start on Until I stop; the status line adds "Not opened yet" / "opened by …". The public page `/l/[token]` is a new `PublicListScreen` (address pill, "Shared by Gabriel & Eva", footer "View only · shared until … · Made with Our Cocon"); its "View only" tag sits beside the eyebrow. `/l/*` never opens the iPhone app (NC-3) and is `noindex`, `no-store`. Links are on the app's host, `app.ourcocon.com/l/…` (NC-11). Share shows on family lists (row ⋮ and the list's top bar), never on Only me lists (NC-5). The Lists "Shared" chip now counts lists with a live link, Groceries included. Deviations: "Shared by" names up to 4 members who have the app; with none, "Shared with you". Movie and place links are refused editing by the database too. Also fixed "Until I stop" on the grocery link: its null end was dropped from the request, so making such a link always failed.
- 2026-12-16: Security review fixes. "Stop sharing" goes through `stop_list_share`, which works also once the family is read-only, so a lapsed family can still take a list off the web. A guest's tick checks the list and link again under its lock and names no member in the family's live message. At most 60 new guests counted per link per hour; requests to the endpoint at most 4 KB (Caddy); the server event waits 2 s at most. The footer of an Until I stop link reads "Shared until they stop sharing". Guest ticks go one at a time, each on the version the last one left.
- 2026-12-17: Fix: the Lists tab crashed when reopened once any list existed. The shared list ids were cached as a Set, which the device's saved cache reads back as `{}`; they are now an array, and a `{}` left by the earlier version is read as none. Same fix for the reminder sheet's quiet hours (spec 059, a Map). Test: `apps/app/lib/saved-cache.test.tsx`.
- 2026-12-17: The address pill at the top of `/l/[token]` is gone (the browser already shows the address).
- 2026-12-18: Changed by Gabriel. Every public page (shared lists, gift lists, groceries, recipes, plans) has a language switch at its top right: English · Français · Español. A guest's pick stays in their browser; a signed-in member's is saved to their account as in Menu › Language.
