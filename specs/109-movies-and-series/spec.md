# 109 — Movies & series lists

**Status**: Built 2026-12-20 (TMDB's free key while TMDB answers, see Decisions) · **Depends on**: 105 (lists, search), 106 (share links), 065 (sheets and popovers), 103 (Help & feedback, for the credit)

A **Movies & series** list: titles with posters, year, genres, cast and director filled in from a film database (TMDB). The family marks what they watched with an eye button, which logs each watch instead of ticking the title off. Layout and copy: `design/ui/OC-Lists.md` § Movies (binding), sources `OC-Movies`, `OC-Movies-Medium`, `OC-MovieDetail`, `OC-MovieFilters`.

## Functional requirements

- **FR-001 Tables.** `list_titles` (`list_id`, `tmdb_id`, `kind` `movie` | `series`, `title`, `year`, `runtime_min` or `seasons`, `genres text[]`, `cast text[]` (top 4), `director`, `overview`, `poster_path`, `trailer_youtube_key` (nullable), `added_by`, `source`, `deleted_at`, stamps; unique `(list_id, tmdb_id, kind)`) and `title_watches` (`family_id`, `tmdb_id`, `kind`, `watched_on date`, `who uuid[]` (members), `logged_by`, stamps; unique `(family_id, tmdb_id, kind, watched_on)`). A watch belongs to the family's title, not to one list: a movie watched from one list shows as watched in every list that holds it (spec 112 relies on this), and removing a title from a list keeps its watches.
- **FR-002 Film database through our server.** A new Edge Function `titles` proxies TMDB search (`/search/multi`, people included), details (`/movie/{id}`, `/tv/{id}` with `credits` and `videos`) and poster URLs, with the key in a Supabase secret `TMDB_API_KEY` (never in the app). The server setup sets it: `infra/provision.sh` asks once for the TMDB key at a hidden prompt, seals it as `tmdb-api-key`, and copies it into each environment's `<env>-supabase.env` as `TMDB_API_KEY`, kept in step when it changes, exactly like `contact-resend-api-key` (spec 090). Raise `infra/VERSION`; Gabriel then runs `infra/bootstrap-from-laptop.sh` once and pastes the key. Locally, `env.example` documents where the key goes for `pnpm dev`. Results cached 7 days per id. The family's language picks TMDB's `language` (en-US, fr-FR, es-ES), falling back to English.
- **FR-003 List page.** Per `OC-Movies`: TopBar (back, Share, List settings), title, search "Search titles, actors, directors" (matches title, cast and director of titles in the list), "Filters · {n}" button, chips "All · To watch · Series", then rows: poster (2:3), title, "{type} · {genre}", "With {cast}", and the **Watched** eye button. "Add a movie or series" opens TMDB search (FR-005).
- **FR-004 Watched button.** A round eye button, never shown as ticked. A tap logs a watch for today (family time zone) with everyone in the family preselected, and the row shows "Watched today · {n}×" ({n} = total watches). One watch per title per day for the family: after that the eye greys out with the label "Already marked watched today" until tomorrow. "To watch" lists titles the family never watched; "Series" lists series only. Watched titles stay in All with "Last watched {date}"; to see them by last watch, sort by Last watched in Filters (FR-007).
- **FR-005 Add a title.** A search sheet over TMDB (titles and people; a person shows their known titles). Tapping a result adds it, with its details, and shows "Added". A title already in the list shows "In the list".
- **FR-006 Title page.** Per `OC-MovieDetail`: poster, title, "{year} · {Movie|Series} · {runtime}", genre pills, overview, Cast (names), "Directed by {name} · tap a name to find more of their films in your lists" (a name runs the list search), the watch log (dates with who watched, chips per member; "Other day" adds a watch on a picked date; a watch can be edited or deleted), "Watched it today" button (greyed after use), "Watch the trailer" at the bottom only when TMDB has a YouTube trailer (opens YouTube), "Added by {name}" plus " via {assistant}" when added through an assistant, and the month.
- **FR-007 Filters.** Per `OC-MovieFilters`: a sheet on the phone, a popover from 600 (spec 065), like Recipes' filters: Type (Both · Movies · Series), Release year (From / to), Genre (pick any), Sort by (Recently added · Last watched · Year · A–Z), Clear.
- **FR-008 Medium.** Two columns of rows (`OC-Movies-Medium`); expanded: the 105 split view.
- **FR-009 Shared view.** On the 106 shell, view-only: the titles with posters and the same chips, no eye button.
- **FR-010 Search in Lists.** Lists search (105 FR-005) matches titles, cast and directors.
- **FR-011 Credit.** Help & feedback (spec 103) gets an "About" line with the TMDB logo and "This product uses the TMDB API but is not endorsed or certified by TMDB.", the logo less prominent than ours.
- **FR-012 Copy and languages.** en/fr/es; titles and overviews come in the family's language from TMDB and are never translated by us.

## Success criteria

- **SC-001** The TMDB key never appears in the app bundle or a response (test).
- **SC-002** Two taps on the eye on the same day by two members create one watch.
- **SC-003** Searching an actor's name in the list finds every title they're in.
- **SC-004** A title with no trailer shows no trailer button.

## Tracking (PostHog)

| Event | When | Properties |
| --- | --- | --- |
| `title_added` | a title is added | `kind`, `from` (search, person) |
| `title_watched` | eye or "Watched it today" or Other day | `from` (row, page, other_day) |
| `title_trailer_opened` | Watch the trailer | — |
| `titles_filtered` | Filters applied | `count` |

## Warnings and errors

- TMDB down or over its limit: "Couldn't reach the film database. Try again." in the search sheet; the list itself still works from saved data.
- No results: "No titles match “{q}”."

## Decisions

- Build now with TMDB's free API key, kept in the `TMDB_API_KEY` Supabase secret. Gabriel has emailed TMDB about using it in a paid app and for a small-app price; the free key is officially for non-commercial use, so this is a stopgap until they answer. *(changed by Gabriel, 2026-12-19; replaces "build last, after TMDB's answer")*
- If TMDB refuses or the price is too high, swap the source in `titles` only (FR-002): Trakt, whose API has been free for paid apps since October 2026 (search, posters, cast, trailers; credit line required), replaces the TVmaze + Wikidata fallback. Every title keeps its `tmdb_id` (Trakt returns it), so saved titles survive the swap; the screens don't change. *(default accepted)*
- Watches are per family and title, across lists (FR-001), so a title in two lists shares one watch log. *(default accepted)*
- The list page has three chips, All · To watch · Series: no Watched chip, no segmented control (sort by Last watched instead). *(changed by Gabriel, 2026-12-19)*
- A series is one title; no per-episode tracking. *(default accepted)*
- "Seen" is called "Watched" everywhere. *(changed by Gabriel on the canvas)*

## Needs your attention

- **Paste TMDB's key.** After the PR merges: `infra/bootstrap-from-laptop.sh <server-ip>` asks for it once ("TMDB key"), then re-run the staging deploy. Locally: `TMDB_API_KEY=` in `.env.local`, then restart `pnpm dev`.
- **TMDB's logo.** FR-011 wants the logo; the credit is text only until you add TMDB's official logo file (from TMDB's brand page). 032-later L242.
- **Deleting a watch is for good.** A watch has no Recently deleted (it's confirmed first, and the title and its other watches stay). Say if it should be kept 30 days like other deletes (constitution VI); then 111's assistant tools would delete softly too. 032-later L243.

## Changelog

- 2026-12-15: Written from the Lists design hand-off (cocon-lists-handoff-20261215).
- 2026-12-19: Build now with TMDB's free key (Gabriel emailed TMDB); Trakt replaces TVmaze + Wikidata as the fallback source; watches move to the family's title (for spec 112); FR-003 chips become All · To watch · Series (Gabriel). From the movie lists hand-off (cocon-movie-lists-follow-handoff-20261219).
- 2026-12-20: FR-002: the TMDB key is set by the server setup script (asked once, sealed, copied to staging and prod), like the contact form's Resend key. *(Gabriel)*
- 2026-12-20: Built. Tables `list_titles` (the spec's `cast` is `top_cast`, a reserved word in SQL; `added_by` is `created_by`) and `title_watches`, writes through `add_list_title` (adding a removed title again brings it back) and `mark_title_watched` (today in the family's home time zone; one a day; "Other day" joins that day's watch); the `titles` Edge Function with `title_cache` (7 days) and 300 calls per member per hour; the key sealed by `infra/provision.sh` (infra VERSION 23). Deviations: rows read "{Movie|Series} · {genre}" (OC-Lists.md) and the Medium source was redrawn as two columns of rows; Filters follow the screen (decade chips fill From / to); the count line shows only with a filter or search on; the title page's ⋯ holds "Remove from the list" (Undo); cast circles show initials (no photos kept); a honey band behind the poster; series say "Created by"; the TMDB credit is text only (L242); deleting a watch is for good (L243). Also removed the Places type (spec 110 dropped): `lists.type`, `ListType`, `ListKind`, `ListFilter`, `ListTypeIcon`, the copy and `shared-list`'s types; `list_share_links.trip_id` stays (L245). New component `WatchedButton`.
