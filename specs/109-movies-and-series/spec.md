# 109 — Movies & series lists

**Status**: Ready, built last (waits for TMDB's answer, see Decisions) · **Depends on**: 105 (lists, search), 106 (share links), 065 (sheets and popovers), 103 (Help & feedback, for the credit)

A **Movies & series** list: titles with posters, year, genres, cast and director filled in from a film database (TMDB). The family marks what they watched with an eye button, which logs each watch instead of ticking the title off. Layout and copy: `design/ui/OC-Lists.md` § Movies (binding), sources `OC-Movies`, `OC-Movies-Medium`, `OC-MovieDetail`, `OC-MovieFilters`.

## Functional requirements

- **FR-001 Tables.** `list_titles` (`list_id`, `tmdb_id`, `kind` `movie` | `series`, `title`, `year`, `runtime_min` or `seasons`, `genres text[]`, `cast text[]` (top 4), `director`, `overview`, `poster_path`, `trailer_youtube_key` (nullable), `added_by`, `source`, `deleted_at`, stamps; unique `(list_id, tmdb_id, kind)`) and `title_watches` (`title_id`, `watched_on date`, `who uuid[]` (members), `logged_by`, stamps; unique `(title_id, watched_on)`).
- **FR-002 Film database through our server.** A new Edge Function `titles` proxies TMDB search (`/search/multi`, people included), details (`/movie/{id}`, `/tv/{id}` with `credits` and `videos`) and poster URLs, with the key in a Supabase secret `TMDB_API_KEY` (never in the app). Results cached 7 days per id. The family's language picks TMDB's `language` (en-US, fr-FR, es-ES), falling back to English.
- **FR-003 List page.** Per `OC-Movies`: TopBar (back, Share, List settings), title, search "Search titles, actors, directors" (matches title, cast and director of titles in the list), "Filters · {n}" button, segmented "To watch · Watched", then rows: poster (2:3), title, "{type} · {genre}", "With {cast}", and the **Watched** eye button. "Add a movie or series" opens TMDB search (FR-005).
- **FR-004 Watched button.** A round eye button, never shown as ticked. A tap logs a watch for today (family time zone) with everyone in the family preselected, and the row shows "Watched today · {n}×" ({n} = total watches). One watch per title per day for the family: after that the eye greys out with the label "Already marked watched today" until tomorrow. "To watch" lists titles never watched; "Watched" lists the rest by last watch ("Last watched {date}").
- **FR-005 Add a title.** A search sheet over TMDB (titles and people; a person shows their known titles). Tapping a result adds it, with its details, and shows "Added". A title already in the list shows "In the list".
- **FR-006 Title page.** Per `OC-MovieDetail`: poster, title, "{year} · {Movie|Series} · {runtime}", genre pills, overview, Cast (names), "Directed by {name} · tap a name to find more of their films in your lists" (a name runs the list search), the watch log (dates with who watched, chips per member; "Other day" adds a watch on a picked date; a watch can be edited or deleted), "Watched it today" button (greyed after use), "Watch the trailer" at the bottom only when TMDB has a YouTube trailer (opens YouTube), "Added by {name}" plus " via {assistant}" when added through an assistant, and the month.
- **FR-007 Filters.** Per `OC-MovieFilters`: a sheet on the phone, a popover from 600 (spec 065), like Recipes' filters: Type (Both · Movies · Series), Release year (From / to), Genre (pick any), Sort by (Recently added · Last watched · Year · A–Z), Clear.
- **FR-008 Medium.** Two columns of rows (`OC-Movies-Medium`); expanded: the 105 split view.
- **FR-009 Shared view.** On the 106 shell, view-only: the titles with posters, To watch / Watched, no eye button.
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

- TMDB's free key is for non-commercial apps and Our Cocon is paid, so the free key is not used. Gabriel asks TMDB for a small-app price (email drafted 2026-12-16; a third party reports $149/month for companies under $1M revenue). Build 109 only once TMDB has answered. If the licence is too expensive, swap the source before building: TVmaze for series (free, credit required, CC BY-SA) and Wikidata for movies (CC0), accepting few movie posters and no trailer button; FR-002 changes, the screens don't. *(Gabriel, 2026-12-16)*
- A series is one title; no per-episode tracking. *(default accepted)*
- "Seen" is called "Watched" everywhere. *(changed by Gabriel on the canvas)*

## Changelog

- 2026-12-15: Written from the Lists design hand-off (cocon-lists-handoff-20261215).
