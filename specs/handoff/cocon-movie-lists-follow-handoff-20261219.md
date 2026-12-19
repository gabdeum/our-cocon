# Hand-off: movie lists to follow (cocon-movie-lists-follow-handoff-20261219)

From the claude.ai canvas "Our Cocon — Movie lists to follow" (https://claude.ai/artifact/G8MG2dEq8TB4VgfMxyTTno), drawn against main @ 751edb6 on 2026-12-19.

## What's inside

- **109 Movies & series (updated)**: build now with TMDB's free key while TMDB answers Gabriel's email; Trakt becomes the fallback source instead of TVmaze + Wikidata; watches belong to the family's title, across lists (needed by 112); the list page uses the drawn chips.
- **112 Public movie lists, browsing and following (new)**: Lists to follow (Cocon families' public lists and Trakt's), Follow (read-only, updates by itself), Make a copy, Add one title to a list, the Public list switch, light moderation, the Trakt credit.
- `design/ui/OC-MovieListsFollow.md` (binding UI doc with the design system check) and 10 screen sources in `design/screens/` (`OC-MovieListsFollow*`, `OC-MovieListFollow*`, `OC-MovieAddToList`, `OC-MovieListSettingsPublic`, `OC-ListsFollowRow`, `OC-ListNewFollow`).
- `specs/README.md` row 109, `design/flows.md` routes, `specs/BUILD-PLAN-lists.md` (109 no longer stops for TMDB).

## Why two specs

109 is the movie list itself and can ship alone. 112 adds a second data source (Trakt), public data shared between families, sync and moderation: it ships separately and needs its own security review. 112 is one spec (15 requirements): splitting browse from public lists would ship a browse page with no Cocon lists in it.

## Decisions

See each spec's Decisions section (all confirmed by Gabriel in the project thread before this PR).

## Claude Code prompt

```
Spec 109 changed and spec 112 is new (see specs/handoff/cocon-movie-lists-follow-handoff-20261219.md).
Decisions in the specs are already confirmed; don't reopen them.

1. Carry on with specs/BUILD-PLAN-lists.md: build 109 with /build-spec 109 in plan mode (TMDB's free key in the TMDB_API_KEY secret; drop the Places type first), then 111, as planned.
2. Then plan spec 112 with /build-spec 112 in plan mode against the code as it is then. List any new question, conflict or unclear point as [NEEDS CLARIFICATION] with your proposed default, add it to specs/BUILD-PLAN-lists.md as PR 7, and stop for my approval before coding.
3. Once I accept: build it, run the security-reviewer (public data between families, a new Edge Function with a secret), push, open the PR with "How to test on dev", and fix until CI is green. Then update design/screens and design/ui to match what shipped, set 112's Status to Built and mark replaced sources as retired in design/flows.md.
4. Stop and ask if something needs a decision the specs don't cover. Don't merge anything.
```
