# Our Cocon — context

Last updated: 30 Dec 2026 (main @ a239d8b).

This is the living, one-page summary of Our Cocon. Design handoffs update it (decisions, open items, in-progress work, new canvases) and Claude Code builds update it (what's built). Keep it short: replace stale lines rather than adding history. The repo holds the full detail and wins over this file: `CLAUDE.md`, `specs/constitution.md`, `specs/README.md` (build order and decision log), `design/README.md`, `design/flows.md`.

## Product
- Our Cocon is a family household app for non-technical families of every age. It's used daily by Gabriel, Eva and their son James.
- **Built:** recipes and cooking mode (timers, Live Activities), groceries (US and EU store profiles), the shared calendar ("Plans": private and surprise plans, travel and time zones, repeating plans), To-dos (reminders: snooze, rollover, quiet hours), Home v2 and the activity feed, Markdown notes, notifications, layouts for larger screens (iPad and laptop), languages (EN/FR/ES), outbound calendar feeds (.ics), the AI assistant connection through MCP, the App Store release with a subscription and free period, and Menu and settings grouped by who they affect, with the Plan page and Help & feedback (specs 100–103). Spec 104: 4+ reminders due at once on one phone arrive as one summary notification. Spec 105: the Lists tab and classic lists (Markdown notes with checklists); Groceries opens from Lists on phones. Spec 106: a family list shared by link (`/l/…`, web only), guests tick boxes when allowed. Spec 107: gift lists (paste a shop link, the photo and price fill in; Surprise mode; ways to chip in), the family side. Spec 108: the gift list's guest page: a guest taps a gift, then buys it on the shop's site or chips in through the family's payment apps (either holds it for an hour, then "ordered" or the part is recorded), and says who it's from; the family sees it taken at once and who once Surprise mode allows (after the date, or once they close the list: closed lists take no guest changes). Spec 109: Movies & series lists (titles from TMDB through our server, free key for now: posters, cast, trailers; the Watched eye logs each watch for the family across lists; filters; a view-only shared page). Spec 111: AI assistants read and change lists, gifts and movies (12 MCP tools) behind the "Lists: read and change" switch; guests and payment details stay hidden.
- **In progress (as of 14 Dec):** offline fixes (branch `claude/funny-ptolemy-lkovac`): grocery ticks hold on a bad connection and work offline, the app opens offline (expired sign-in token; a web service worker), and the bobbing Peapod loader shows until the app is ready.
- **Lists (specs 105–112):** all built. 112: families make a movie list public, and follow or copy lists from other Cocon families and from Trakt (it needs Trakt's free Client ID on the server; not yet checked against the real Trakt). TMDB's answer on a paid licence is still pending (109 runs on the free key). 113: "Gift ideas" are now **Wish lists** with tags; **Gift list mode** (people with the link buy or chip in) replaces the Surprise mode switch; link previews read more shops (Zara and La Redoute refuse our server, so only the address's words are used); an assistant can send a picture's address, and the item form pastes a copied picture. Recipes do both too, and assistants are asked to find a picture for each new recipe. Places and trips (was 110) were dropped on 2026-12-18: they'll be their own app, later.
- **Recipe lists (spec 114):** merged: a fourth kind of list, filled by hand or by itself with every new recipe, a Lists pill on Recipes, shared view only, tools for assistants. The regular list kind is now "Notes". Release the server and `pnpm update:prod` together: an app without the update can't read a recipe list.
- **Public lists and following (spec 115):** merged: Lists to follow covers recipes, movies and wishes; a followed list's recipes show in Recipes, read-only, and any can be saved as our own; a family's lists can be hidden or reported. A list's share sheet has one choice, "Only with the link" or "Public in Our Cocon" (Notes and Gift list mode: link only); a public list always has a view-only link whose page shows "Shown as", never first names or notes, even after it's private again. Public pages have a globe language menu. Before releasing 115: answer App Store Connect's age-rating questions again (families see others' recipes and photos).
- **More recipes (spec 116):** merged: from Recipes, one page to search other families' public recipes (names and ingredients, in any language) or recipe lists, with the week's popular ones first. The family's own recipe lists are there too.
- **Editing by link (spec 117):** merged: a Notes list or wish list shared by link is Just look (the default) or Edit, without an account; the family sees the change and can undo it for 7 days. Never on a public list, one that was public, or in Gift list mode. Links from before only tick. Before deploying it, run `infra/bootstrap-from-laptop.sh <server-ip>` before deploying (server scripts v25).
- **Notifications for followed lists (spec 118):** merged: whoever follows a list hears when its maker adds something, at most once a day per list, after quiet hours; off for all lists in Notifications, or for one in its settings. Specs 114–118 are then done (`specs/BUILD-PLAN-recipe-lists.md`).
- **Find lists one kind at a time (spec 119):** built, in review: Lists to follow asks for the kind first (or takes it from the Lists tab's filter, or New list), then shows and searches only that kind. App only: `pnpm update:prod` is enough.
- **Shared lists in your cocon (spec 120):** built, in review: movie and recipe lists can be shared to edit too; any list shared by link can be added to a cocon ("Shared with us" in Lists), and a cocon puts its own recipes on a recipe list shared to edit, where they stay its own. It has a migration: release the server first, then `pnpm update:prod`.
- **iPhone version:** 1.0.0 is live on the App Store. Next is 1.4.0 (`apps/app/app.json`, wish lists and tags; it needs a new build for React Native 0.88.2), with the prod tag `v1.4.0`.
- **Designed outside the repo:** inbound calendar sync (V2/V3), the iPad and laptop onboarding screens (`OC-Onboarding-Wide-*`, which no spec references), and feedback surveys.
- **Naming in the app:** Events are "Plans", Reminders are "To-dos", Home is "Today".
- **Positioning:** "your assistant knows you best". The main assistant examples are adding plans, adding to-dos and creating recipes.
- **Marketing priority:** family plans, then to-dos, then cooking, then shared lists (coming soon). Copy is very plain.
- **Brand:** the "Honey & Olive" palette, the Nunito font, light theme only, and the "Peapod" logo (a honey pea in an olive pod).

## Stack (summary)
- pnpm monorepo in TypeScript, with Expo and Expo Router (web and iOS) and NativeWind.
- Supabase is self-hosted on Hetzner, with a path to Supabase Cloud. Cloudflare handles DNS.
- The MCP server is at mcp.ourcocon.com. It's listed in the Claude directory and as a ChatGPT plugin (the app and the website link to both pages), and being prepared for the Gemini directory.
- Other services: PostHog, Resend, and EAS on the free plan (15 iOS builds a month, so avoid unnecessary builds).
- Hosts: `app.`, `mcp.` and `api.ourcocon.com`, each with a `-staging` version.

## Design → code workflow
1. **Design** in the claude.ai Project. Pull `main` first, read this file and recreate the current screens from the code, then design the changes. Use a new canvas per feature.
2. **Hand off** with the `code-handoff-package` skill. It confirms open decisions in chat, then pushes a specs PR (or makes a zip that unzips into a uniquely named folder from ~/Downloads, which Claude Code copies and never moves).
3. **Build** in Claude Code, one spec per session: `/build-spec NNN` in plan mode, then approve the plan. A spec is done when CI is green on the PR. Changes touching auth, RLS, the MCP server or user data get the security-reviewer.
4. **Close the loop.** After building, update `design/screens` and `design/ui` to match what shipped, set the spec's Status to Built, mark retired sources in `design/flows.md`, and update this file.

### Why designs drifted before (fixed by the rules above)
- Design chats started from old canvases, not the code.
- Handoffs added new "V2" sources and left the old ones in place (`OC-Menu` and `OC-MenuV2`, `OC-Home` and `OC-HomeV2`, `OC-SettingsNotif` and `OC-SettingsNotifV2`). Only `flows.md` says which one is current.
- Spec Status lines weren't updated after a build (caught up on 14 Dec: every built spec now says Built).

## Repo map (design-relevant)
| What | Where |
| --- | --- |
| Design system (tokens, 24 components, patterns) | `design/system/`, built with `packages/ui` |
| Screen sources (structure and copy, 390 px) | `design/screens/*.dc.html` (about 130) |
| Behaviour, states and copy per screen | `design/ui/*.md` |
| Screen → route → spec, and retired screens | `design/flows.md` |
| Specs (about 103, one folder each) | `specs/NNN-*/spec.md`, build order in `specs/README.md` |
| Past handoff notes | `specs/handoff/` |
| App routes | `apps/app/app/` (tabs: Home, Calendar, Recipes, Groceries, Menu) |
| Copy | `apps/app/strings/en.ts` (plus fr, es) |
| Claude Code setup | `CLAUDE.md`, `.claude/skills/` (build-spec, add-component, add-table, translate), `.claude/agents/` |

## Design canvases on claude.ai (history; the repo is current)
| Canvas | Slug | Notes |
| --- | --- | --- |
| Our Cocon (Design System) | e11a4a54-c3b1-475e-8f3a-b94302fe70dd | Namespace `our-cocon`. Mirrors `design/system/` |
| Our Cocon — Design (original V1 screens) | c8c1f47c-76ea-45b9-a957-85541d62f325 | Recipes, groceries, calendar. Outdated |
| Cocon — iPad & Laptop | 7a43a0e5-c2a2-47de-8b9c-f5ab64e92be5 | Specs 063–069, built |
| Cocon — Markdown notes | 33cef988-ad08-4d75-b6b5-607430605a50 | Specs 073–074, built |
| Our Cocon — Onboarding | 03d7197e-821b-4e16-bd9b-afb60bed71c7 | Specs 084–089 |
| Our Cocon — Feedback survey mockups | e792e4eb-bba9-4c0a-a9af-b802a3087b72 | Specs 080–083 |
| Our Cocon — Lists | d82b9ea9-6410-4bc3-8dde-079b21a3dd83 | Specs 105–111, built |
| Our Cocon — Movie lists to follow | (see spec 112) | Spec 112, built |
| Our Cocon — Share and find lists | 71519059-a70b-4994-bfff-9e9172359076 | Specs 114–119 (built) |
| Cocon — Lists & Movie Watchlist | 2bed6960-f156-47a9-8b06-d89edfdb2529 | Earlier Lists exploration |
| Cocon — Reminders | 158246bb-31ca-4883-a206-9c471ca1c187 | Specs 056–060 and Home v2 (096), built |
| Our Cocon — Home redesign | c2f6a375-5f42-41bc-9c0f-7ba976d971a0 | Home v2 explorations |
| Our Cocon — Menu & settings | c8e08e5d-37eb-4391-8ab9-b6f739d8ff82 | Specs 100–103, built |
| Our Cocon website | 90179b51-4b22-4e34-ad5d-86819536c526 | Spec 090 |
| Our Cocon – App Store screenshots | c4694f1a-39ac-47a6-91b3-193f23347253 | Listing images |
| Our Cocon Logo | 3d685707-4cbd-487c-a3c6-40a44f8faaca | Rejected concepts. The final mark is in `design/brand/` |

## Open items from past chats
- **Calendar:** who can edit shared calendars, whether kids can connect a calendar, and inbound sync (V2 needs Google and Microsoft app review, plus a privacy policy).
- **Onboarding:** iPad and laptop screens are designed but no spec references them.
- **Travel time zones (071):** repeating to-dos are worked out on the family's zone (app, notifier and MCP alike); a member's own timed to-dos while away can drift by an hour in the weeks when the two zones' daylight saving differs.
- **Outbound calendar defaults to confirm:** the calendar name "Cocon – {family name}", a "Kids" chip only when the app knows who the children are, and the provider guide defaulting to Apple on iOS and Google elsewhere.
