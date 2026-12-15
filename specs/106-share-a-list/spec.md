# 106 — Share a list by link

**Status**: Ready · **Depends on**: 105 (lists), 072 (grocery share link, sheet and endpoint pattern), 054 (Universal Links), 063 (tiers)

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
