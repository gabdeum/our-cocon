# 112 — Public movie lists, browsing and following

**Status**: Built 2026-12-22 · **Depends on**: 109 (movie lists, `titles`, watches per family), 105 (lists, List settings, New list), 103 (Help & feedback: About credit, Report), 065 (sheets and popovers), 067 (split view)

Families get ready-made movie and series lists for inspiration. **Lists to follow** shows lists made by other Cocon families (lists they made public) and by Trakt members (Trakt's public lists, such as its Christmas lists). A family can **Follow** a list: it sits in their Lists, can't be edited, and updates when its maker changes it. Or they can **Make a copy**: a normal Movies & series list of their own. They can also add one title to one of their lists. A family can make any of its own movie lists **public**. Layout and copy: `design/ui/OC-MovieListsFollow.md` (binding), with screen sources `OC-MovieListsFollow`, `-Medium`, `-Wide`, `OC-MovieListFollowPreview`, `OC-MovieAddToList`, `OC-MovieListFollowed`, `OC-MovieListFollowedSettings`, `OC-MovieListSettingsPublic`, `OC-ListsFollowRow`, `OC-ListNewFollow`.

## Functional requirements

- **FR-001 Tables** (`add-table` skill). On `lists` (movie lists only): `public boolean` (default false), `public_name text` (40), `public_about text` (120), `public_at`, and for a followed list `follows_source` (`cocon` | `trakt`), `follows_ref` (the Cocon list id or the Trakt list id), `synced_at`. A followed list's `list_titles` are written only by the sync (FR-006): members can't add, edit or remove them (RLS and RPC refuse), but they can log watches (109 FR-004, per family and title).
- **FR-002 Trakt through our server.** A new Edge Function `list-sources` calls Trakt's public API with the `TRAKT_CLIENT_ID` Supabase secret (never in the app): `/lists/trending`, `/lists/popular`, `/search/list?query=`, `/lists/{id}` and `/lists/{id}/items`. Browse results are cached 6 hours and a list's items 24 hours. Each item is matched by its `tmdb_id` to 109's `titles` for details and posters; an item without one is skipped. Only Trakt lists with 25 or more likes, or Trakt's own lists, and with 5 or more titles are shown. No Trakt sign-in.
- **FR-003 Lists to follow page** (`/lists/follow`, pushed). Per `OC-MovieListsFollow`: back, overline "Movies & series", title "Lists to follow", the intro line, search "Search lists, like “Ghibli” or “road trip”" (Cocon lists by name and line, Trakt by its list search), chips **All · Cocon families · Trakt**, then **For the season** (a horizontal row of cards for a search term picked by the family's month: Christmas in December, Halloween in October, Valentine's Day in February, Summer in July and August; hidden otherwise) and **Popular this week** (Cocon: most new follows in 7 days; Trakt: trending). A card: poster fan, name, "{maker} · {Cocon|Trakt} · {n} titles · {♥ likes | n follow}", and the Following tag when the family follows it. Footer "Lists made by Cocon families and by Trakt members."
- **FR-004 Ways in.** The Lists tab gets a "Find movie lists to follow" row (hint "Christmas, Ghibli, Oscar winners…") under All lists once the family has a Movies & series list (`OC-ListsFollowRow`). The New list sheet shows "Or follow a list people made" under the kinds while Movies & series is picked (`OC-ListNewFollow`).
- **FR-005 A list before following** (`/lists/follow/[source]/[ref]`). Per `OC-MovieListFollowPreview`: overline "By {maker} on {Trakt|Cocon}", name, "{n} titles · {♥ likes | n follow} · updated {when}", the maker's line about it, **Follow** (olive) and **Make a copy** (soft), the hint "Following keeps it in your Lists as {maker} made it, and updates it when they change it. A copy is yours to change.", then "In this list" with "{n} already in your lists" and rows (poster, title, "{year} · {Movie|Series} · {genre}", "In {list}" / "In {list} · watched" when the family has it) each with a + that opens Add to a list (FR-008). First 50 rows, then "+ {n} more" loads the rest. "Report this list" at the bottom (FR-012). Once followed, the buttons become "Following. It’s in your Lists." with Open.
- **FR-006 Follow.** Creates a family Movies & series list (visibility The family) with the source's name and titles, linked by `follows_source`/`follows_ref`. It syncs when opened if `synced_at` is over 6 hours old and once a day otherwise: new titles show "New in this list" for 7 days, removed titles leave (their watches stay, per 109). A family follows a given list once. The Lists tab row detail reads "Following · {n} titles · {n} watched".
- **FR-007 Followed list page.** Per `OC-MovieListFollowed`: back and List settings only (no Share, no Add button), overline "Following · by {maker}", name, "Updates by itself · {n} new this week", the 109 search, Filters and chips, rows with the Watched eye. A title's page (109 FR-006) shows "Add to a list" instead of its edit and remove actions.
- **FR-008 Add to a list** (sheet, `OC-MovieAddToList`). "Add {title} to…" with the title's poster and line, the family's own movie lists (followed lists left out) each with Add / Added, and "New list" (opens New list with Movies & series picked, then adds the title). Hint: "Lists you follow aren’t here: they change only when their maker changes them."
- **FR-009 Followed list settings** (sheet, `OC-MovieListFollowedSettings`): a card with the name and "Made by {maker} on {Trakt|Cocon}. Its name and titles change only when they change them.", Who sees it, **Make it ours** ("Stop following and keep a copy you can change. Watches stay.") and, for Trakt, **See it on Trakt** (opens trakt.tv), then **Unfollow** (outlined red) with "It leaves your Lists. Your watches are kept, so following again brings them back."
- **FR-010 Make a copy / Make it ours.** A new Movies & series list (or the followed list itself, unlinked) with the same name and titles, no link back. Toast "Copied. It’s yours to change."
- **FR-011 Make a list public** (`OC-MovieListSettingsPublic`). In a family movie list's List settings, under Who sees it: a **Public list** switch ("Other Cocon families can find it in Lists to follow and follow it. They see its name and titles, never your watches or who’s in your family."). On: **Shown as** (defaults to the cocon's name, 40 characters), **A line about it** (optional, 120) and "{n} families follow it". The Lists tab row detail starts "Public · ". A public list exposes only its name, line, Shown as, titles and follower count: never watches, members, notes or who added a title. Cocon followers read its titles live (no 6-hour wait). Turned off or deleted: each follower's list becomes their own copy, and they see once "{name} isn’t shared any more, so it’s now your own copy."
- **FR-012 Safety.** A public Cocon list shows in Lists to follow only with 5 or more titles. Names, Shown as and lines go through a word filter (one list per language, en/fr/es) and are refused with "Please choose other words." **Report this list** opens Help & feedback's Write to us (spec 103) with the message filled in, ready to edit and send:
  ```
  Report a list
  List: {list name} ({Cocon|Trakt} · {list id})
  Reason: 
  ```
  with the cursor after "Reason: " (copy in en/fr/es; the list name is never translated). There's no hiding tool: Gabriel handles reports by hand. At most 20 public lists per family.
- **FR-013 Credit.** Help & feedback's About gets "Our Cocon uses Trakt but is not endorsed or certified by Trakt." under the TMDB line (109 FR-011), and the App Store description gets the same line (`docs/operations.md`, listing text). The website's footer shows it too, so it can be read without signing in.
- **FR-014 Widths.** Medium: Lists to follow in two columns of cards (`OC-MovieListsFollow-Medium`); Add to a list and the settings sheets become centred cards (spec 065). Expanded: the list column beside the open list in the split view (spec 067), the list's titles as a 6-column poster grid with a + on each poster (`OC-MovieListsFollow-Wide`).
- **FR-015 Copy and languages.** en/fr/es; list names, lines, makers and titles are never translated. Trakt lists are shown in whatever language their maker wrote.

## Success criteria

- **SC-001** `TRAKT_CLIENT_ID` never appears in the app bundle or a response (test).
- **SC-002** Reading a public list as another family returns no watch, member, note or `added_by` (RLS/RPC test).
- **SC-003** A member can't add, edit or remove a title in a followed list (RLS test), but can log a watch.
- **SC-004** Making a public list private or deleting it turns every follower's list into an unlinked copy with the same titles.
- **SC-005** A Cocon list with under 5 titles never shows in Lists to follow.
- **SC-006** Report this list opens Write to us with "Report a list", the list's name and id, and "Reason: " filled in.

## Tracking (PostHog)

| Event | When | Properties |
| --- | --- | --- |
| `follow_lists_opened` | Lists to follow opens | `from` (lists_row, new_list) |
| `follow_list_viewed` | a list's page opens | `source` (cocon, trakt) |
| `list_followed` | Follow | `source` |
| `list_unfollowed` | Unfollow | `source` |
| `list_copied` | Make a copy or Make it ours | `source`, `from` (preview, settings) |
| `follow_title_added` | Add in Add to a list | `source` |
| `list_made_public` / `list_made_private` | the Public switch | — |
| `list_reported` | Report this list (Write to us opened) | `source` |

No list names, makers or search words go to PostHog.

## Warnings and errors

- Trakt down or over its limit: "Couldn't reach Trakt. Lists from Cocon families still show." (the Trakt chip shows the same line).
- No results: "No lists match “{q}”."
- Follow or copy failed: "Couldn't follow this list. Try again." / "Couldn't copy this list. Try again."
- A list that's gone: "This list isn’t shared any more."
- Offline: Follow, Make a copy and Add are greyed, like other list writes.

## Decisions

- Third-party source: Trakt only for now; `follows_source` leaves room for more sources later. Its API Use Policy (updated October 2026) makes Standard access free for paid apps with no fee or revenue share, allows public discovery without sign-in, requires the credit line in FR-013, and forbids redistributing its data as a feed. Letterboxd's API is refused for this kind of use. *(changed by Gabriel, 2026-12-19: Trakt for now, open to more)*
- Follow is read-only and syncs by itself; Copy is a separate list with no link. *(default accepted)*
- Only Trakt lists with 25+ likes (or Trakt's own) and 5+ titles, and Cocon lists with 5+ titles, are shown. *(default accepted)*
- Public lists show under a "Shown as" name (the cocon's name by default), never members' names. *(default accepted)*
- A public list turned private or deleted leaves followers with their own copy. *(default accepted)*
- Moderation: word filter, and Report this list opens a pre-filled Help & feedback message (name, id, "Reason: "). No hiding tool. *(changed by Gabriel, 2026-12-19)*
- Cocon lists stay in Cocon: nothing is sent to Trakt. *(default accepted)*
- Any movie list can be made public, Only me lists included (public doesn't change who in the family sees it). *(default accepted)*
- Build after 111. *(default accepted)*

## Changelog

- 2026-12-19: Written from the movie lists hand-off (cocon-movie-lists-follow-handoff-20261219), canvas "Our Cocon — Movie lists to follow".
- 2026-12-19: Gabriel's answers: Trakt only for now (open to more sources), Report this list pre-fills Write to us with the list's name, id and "Reason: ", no hiding tool; other defaults accepted.
- 2026-12-22: Built, with the twelve defaults Gabriel accepted (NC-14 to NC-25 in `specs/BUILD-PLAN-lists.md`). A list taken down by hand gets `public_blocked_at` (docs/operations.md, "Taking a public movie list down"). Deviations, all "existing component wins": selected chips are honey and Filters is ink, as on 109's page. A seasonal list isn't repeated under Popular this week. A change to a Cocon list reaches its first 50 followers at once and the others on opening it (every 6 hours) or at night, so the maker's own change never times out. The expanded grid has fewer than 6 columns under about 1180. Trakt was checked against a stand-in, not the real service: see 032-later L252.
- 2026-12-24: The Trakt credit is also in the website's footer (FR-013), where anyone can read it.
