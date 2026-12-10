# Build plan: Home v2 (specs 096–101)

The single source of truth for building the Home v2 hand-off. Read this first after a `/compact`, then carry on with the first unticked PR.

**Status: waiting for Gabriel's answers (Q1–Q20) and approval.** Nothing is built yet.

## Context
The Home v2 hand-off (cocon-home-v2-handoff-20261209) replaces most of today's Home (spec 028, with 051's cooking cards, 057's Reminders card, 026's activity and 068's wide layout). Today Home is: brand row · greeting · Reminders card · calendar card (Today / This week, "+", birthday banner) · two count tiles (to buy, family recipes) · latest-recipe hero, or the cooking carousel · Latest activity (All / AI only) · "Invite your family" card. The new Home is: brand row · date · greeting · day sentence · three quick buttons · cooking cards · Today's plans · My to-dos · recipe card · Latest activity. It also renames "Events" to "Plans" and "Reminders" to "To-dos" in user-facing text, and adds two shared long-text styles.

Placeholders: H1 → 096, H2 → 097, H3 → 098, H4 → 099, H5 → 100, H6 → 101. Hand-off PR: #171 "Home v2: specs and design", branch `handoff/cocon-home-v2-handoff-20261209`.

## Rules for every PR
- **One PR per spec, 6 PRs, in the order below.** Every PR changes `HomeScreen.tsx`, so each branches from the previous PR's branch (the first from the hand-off branch) and says so in its description. Nothing is merged.
- **Each PR leaves a working Home.** 096 removes only what it replaces (the two tiles); the calendar card goes in 097 and the Reminders card in 098, when their replacements arrive (spec 096 FR-004 is done across 096–098).
- **Build:** `/build-spec NNN`, `pnpm test <path>` while iterating, and CI green on the PR (no local `pnpm check`). Then the `reviewer` subagent, plus `security-reviewer` on 097 (surprise and private events) and 098 (the `reminders_home` change).
- **Paperwork:** Changelog line in the spec, `032-later` updates, new events listed in the PR, strings in en, fr and es through the `translate` skill. The PR and the final message end with "How to test on dev".
- **After the PR:** tick it here with the link and the decisions made, then `/compact` (or stop and tell Gabriel the next PR).
- **Releases:** no native packages or `app.json` changes are planned, so every PR ships as an update. 098 has a migration: release the backend first.

## PRs
- [ ] **101 "Plans" and "To-dos" naming, and long-text rules.** Branch `101-naming-and-long-text` from the hand-off branch.
  - `packages/ui`: two shared text styles, as a `fit` prop on `Text` (`fit="wrap"` and `fit="oneLine"`: one line with "…", `numberOfLines={1}`, `flexShrink: 1`); badges, numbers and icons get `flexShrink: 0`. Shown in the dev gallery.
  - Strings: "Events" → "Plans", "Reminders" (the to-do kind) → "To-dos", "Event reminders" → "Plan reminders", in `apps/app/strings/{en,fr,es}.ts` (Home, calendar, Reminders screen, settings), the notification text (`packages/notify` and `apps/notifier`), and the calendar/reminders package words. Not code, tables, routes or analytics names. Scope of assistant replies: Q2. Words in French and Spanish: Q3.
  - Test: a pseudo-locale (every string 40 % longer) render test for Home (Q4).
  - Depends on 076–077.
- [ ] **096 Home v2: layout, day sentence and quick buttons.** Branch `096-home-layout-and-glance` from 101.
  - New order (FR-001), date + greeting + day sentence (FR-002, a pure function `daySentence()` in `apps/app/lib/home.ts` with the SC-001 unit tests), three quick buttons (FR-003, new `QuickButton` in `packages/ui`) replacing the two `StatTile`s, the card header pattern (FR-005, `IconTile` at 36 px plus title, as a `HomeCardHeader` in `packages/ui`).
  - Routes: Plans → `/calendar?view=agenda&from=home` (the agenda opens at today); To-dos → `/reminders?mine=1` (new param, Q5, added to `design/flows.md`); To buy → `/groceries`.
  - Counts: plans today (from the events query Home already loads), my open to-dos due today or overdue (needs 098's `reminders_home` change, Q6: 096 counts through `loadReminderSection` until then), unticked grocery items (`toBuyCount`, as today).
  - Wide screens (068): Q9. Events: `home_quick_button_tapped`; `home_tile_tapped` retired (Q18).
- [ ] **097 Home: Today's plans card.** Branch `097-home-todays-plans` from 096.
  - Replaces `CalendarCard` (Today / This week, "+", `WeekStrip`, birthday banner) with `TodaysPlansCard`: multi-day block (new `MultiDayBlock` in `packages/ui`), rows (`EventListRow` gains the 26 px member circle and "Now"), top 3 + footer, empty state with "Next up" over 14 days (the events query widens from 7 to 14 days).
  - Privacy: rows go through `viewFor` as today (private → "Busy", opens OC-CalBusy; surprise → its cover). SC-001 uses 043's fixtures.
  - Questions: Q10 (trips and the day sentence), Q11 (birthday ages), Q12 ("Show birthdays"). Events: `home_plan_opened`, `home_plans_see_all`; the `homepage_calendar_*` events stop firing (Q18).
- [ ] **098 Home: My to-dos card.** Branch `098-home-my-todos` from 097.
  - Migration: `reminders_home(p_tz, p_mine)` (Q6) plus a `total` count; pgTAP test; `@cocon/data` `loadRemindersHome` gets `mine`. Security review.
  - Replaces `RemindersCard` on Home with `MyTodosCard` (`ReminderRow` gains a `compact` look: no member dot, no ⋮). Tick to complete, struck through until Home is left (as today). Tap opens the drawer (`ReminderDrawerHost`). Empty state always shown (Q8). Check-in rows: Q7.
  - The quick button's count switches to `reminders_home`'s `total`. Events: `reminder_completed` (`source: 'home'`, exists), `home_todos_see_all`.
- [ ] **099 Home: recipe card (latest, tonight, cooking).** Branch `099-home-recipe-card` from 098.
  - New compact `HomeRecipeCard` in `packages/ui` (80 px photo, chip, title, info) replacing `HeroCard`/`HeroCarousel` on Home only (the recipe pages keep theirs). Latest (from `loadHomeHero`), Tonight behind a flag that stays off (`HOME_TONIGHT`, Q19), Cooking (from `useOpenCooks`, live through 051's `cook_sessions`), ⋮ → Resume · Done · Stop with a "Stop cooking {title}?" Dialog (`useCookActions`). Carousel of 300 px cards with snap and peek when 2+.
  - Timer line: Q16. No recipes yet: Q17. Events: `home_recipe_card_tapped`, `home_cooking_action`; `home_hero_opened` retired (Q18).
- [ ] **100 Home: Latest activity, simplified.** Branch `100-home-activity` from 099.
  - `ActivitySection` on Home: card header pattern, no All / AI only toggle, the same 26 px member circle for people and assistants (`ActivityRow`), 48 px rows with dividers, last 3 entries, "See all activity" → `/activity`. The `/activity` screen keeps its own filter. `homepage_activity_filter_changed` stops firing on Home (Q18).

## Name check against the code (step 6)
| Name in the specs | In the repo today | Plan |
| --- | --- | --- |
| Text styles `wrap`, `oneLine` | No clash. `theme.text` has variants (`displayXl`, `displayLg`, `timer`, `stat`, …); `Text` has no fit/truncation prop | `fit` prop on `Text` (101) |
| Card header (36 px icon tile + title) | `IconTile` exists | `HomeCardHeader` built on `IconTile` |
| Quick buttons | `StatTile` (today's two tiles), `AppTile`, `ToggleTile` exist | New `QuickButton` (number + label on one baseline); `StatTile` stays for other screens |
| Plans rows, multi-day block | `EventListRow size="sm"`, `CalCard`, `CalCardBanner`, `WeekStrip` exist | Reuse `EventListRow`; new `MultiDayBlock`. `CalCard`/`CalCardBanner`/`WeekStrip` and `apps/app/components/home/CalendarCard.tsx` leave Home (deleted if nothing else uses them) |
| To-do rows | `ReminderRow` (member dot, ⋮), `RemindersCard`, `HomeReminders` exist | `ReminderRow` `compact`; new `MyTodosCard` |
| Recipe / cooking card | `HeroCard`, `HeroCarousel` (`Card.tsx`), `CookSessionCard` (Recipes list), `RecipeItem` exist | New `HomeRecipeCard` (not "RecipeCard", to avoid confusion with `RecipeItem` and `CookSessionCard`) |
| Activity rows | `ActivityRow`, `ActivitySection` exist | Restyle, keep the names |
| "Plans" (copy) | **Clash:** "Plan" already means the subscription (095: Settings › Plan, paywall, "Free plans"; 088 plan explainer) | Q1 |
| `reminders_home` | Exists, **family-wide** (no "mine"), check-in rows first, returns `rows`, `more_today`, `snoozed` | Q6, Q7 |
| `/reminders` "Mine" | A saved per-person preference (`useReminderMine`), not a URL param | Q5 |
| Events `home_quick_button_tapped`, `home_plan_opened`, `home_plans_see_all`, `home_todos_see_all`, `home_recipe_card_tapped`, `home_cooking_action` | None exist. `reminder_completed` exists with `source: 'home'` | New; overlaps in Q18 |
| Birth year (097 "age today") | No birth year anywhere: birthdays are yearly all-day events (035 FR-006) | Q11 |
| Cooking timers (099 "Timer: mm:ss left") | Timers live on each device (no table); cooking sessions are shared (`cook_sessions`) | Q16 |
| "Tonight" (recipe scheduling) | Doesn't exist | Flag, off (Q19) |

## Where today's Home differs from the specs
- **Order and blocks:** Reminders card above the calendar card, then the two tiles, the hero, activity and the invite card. No day sentence, no quick buttons.
- **Greeting:** "Good morning / Hi / Good evening {name}" by time of day; 096 writes "Hi {first name}" (Q13).
- **Calendar card (028):** Today / This week toggle, "+", week strip, a birthday banner from 3 days ahead, event reminders as bell rows, "Open calendar". 097 shows today only, birthdays only on the day, multi-day plans in their own block, top 3.
- **Reminders card (057):** "+", member dots, ⋮, a "{n} more today · {n} snoozed" footer, household-wide rows, hidden when the household has no reminders, check-in rows first (082). 098: mine only, no "+", no dots, an empty state.
- **Tiles:** "to buy" and "family recipes" count tiles; 096 replaces them with Plans / To-dos / To buy buttons.
- **Hero (028 FR-005):** a tall photo card with time, servings and "{n} to buy" chips; "Add your first recipe" card when there are none. 099: an 80 px compact card, no chips.
- **Cooking (051):** full hero cards with Cancel / Done / Resume always visible; Cancel has an undo toast, no confirmation. 099: compact dark card, ⋮ → Resume / Done / Stop, Stop asks first.
- **Activity (026, 028):** All / AI only toggle, one entry on phones (028 deviation), AI rows look different. 100: no toggle, 3 entries, same look.
- **Wide screens (068):** two columns (Reminders, calendar, hero | tiles, activity, invite). Not drawn for v2 (Q9).

## Open questions (answer before building)
Each has a recommendation; "accept all" works.

- **Q1 "Plans" vs the subscription "Plan".** Settings › Plan, the paywall and "Free plans" already use "plan" for the subscription. *Recommend:* go ahead with "Plans" for calendar items and keep "Plan" for the subscription (the contexts never share a screen). Alternative: rename the subscription to "Membership".
- **Q2 Assistant replies (101 FR-001).** CLAUDE.md says MCP tool text stays English, and 091 checks the tool contract in CI. *Recommend:* leave the MCP server out of 101 (tool names, descriptions and replies keep "event" and "reminder"); assistants word things their own way anyway.
- **Q3 French and Spanish words.** 101's note "Earlier decision was English only" is out of date: 076 ships French and Spanish. *Recommend:* fr "Programme" (Home card "Au programme aujourd'hui") and "À faire"; es "Planes" and "Pendientes". Say if you prefer others.
- **Q4 101 SC-001 "screenshot test".** The repo has no screenshot testing (Vitest + Testing Library only). *Recommend:* a render test with a +40 % pseudo-locale that checks every text element has its rule (wraps, one line, never shrinks), plus a manual check on dev. Adding real screenshot tests is a separate project.
- **Q5 "Reminders screen, Mine".** *Recommend:* `/reminders?mine=1` switches the saved filter to Mine (as if tapped), added to `design/flows.md`.
- **Q6 `reminders_home` is family-wide.** *Recommend:* add `p_mine boolean default false` (mine = assigned to me or Everyone) and a `total` count, in 098; until 098, 096 counts mine with `loadReminderSection`.
- **Q7 Check-in rows (082)** are first in today's Reminders card; 098 doesn't mention them. *Recommend:* keep a pending check-in first in My to-dos (it's yours), counted in the To-dos button.
- **Q8 Empty My to-dos.** 057 hides the card when the household has no reminders; 098 shows "Nothing to do today." *Recommend:* always show it (098).
- **Q9 Wide screens (068).** *Recommend:* greeting, day sentence and quick buttons full width on top; then two columns: Today's plans and My to-dos | recipe or cooking card and Latest activity. Described in OC-HomeV2.md, 068's Changelog notes it.
- **Q10 Trips and the day sentence.** "Trip/Travel" = Type Travel (041). "{member} is in {place}" needs the event's Where. *Recommend:* only Travel plans count as "away"; no Where → "{member} is away" (new copy). Other multi-day plans don't change the sentence.
- **Q11 Birthday ages.** There's no birth year. *Recommend:* no age for now ("Eva's birthday"); add a birth year later through 032-later.
- **Q12 "Show birthdays" off (029).** *Recommend:* hides birthdays from the multi-day block and the day sentence. Birthdays now show on the day only (today's 3-days-ahead banner goes away with the calendar card).
- **Q13 Greeting.** *Recommend:* keep today's time-of-day greeting (the canvas was drawn in the daytime).
- **Q14 Private and surprise plans in the counts.** *Recommend:* "Busy" plans count and show as rows (they open OC-CalBusy); a surprise shows its cover to the person it's hidden from.
- **Q15 "Invite your family" card and the offline banner.** Not in the v2 order. *Recommend:* keep both: the banner under the greeting, the invite card last.
- **Q16 Timer line on other phones.** Timers live on each phone. *Recommend:* "Timer: {mm:ss} left" on the phone running the timer; elsewhere "{name} · started {relative}". SC-002 holds on the same phone.
- **Q17 No recipes yet.** 099 has no state for it. *Recommend:* keep 028's "Add your first recipe" card in the recipe card's place.
- **Q18 Events that overlap or stop firing.** *Recommend:* add the six new events; keep `cook_resumed` / `cook_finished` / cancel events (they fire from the cooking actions wherever they're used); remove from `analytics.ts` the Home events nothing fires any more: `home_hero_opened`, `home_tile_tapped`, `homepage_calendar_toggled`, `homepage_calendar_add_tapped`, `homepage_calendar_day_picked`, `homepage_activity_filter_changed` (PostHog keeps their history). `homepage_calendar_event_tapped` is replaced by `home_plan_opened`.
- **Q19 "Tonight".** *Recommend:* build the state in `HomeRecipeCard` and the dev gallery, behind `HOME_TONIGHT = false` in `apps/app/lib/home.ts`, with no data source until recipe scheduling exists (032-later row).
- **Q20 Spec defaults flagged in "Needs your attention".** *Recommend:* accept them: Busy from 6 plans + to-dos; the sentence counts my to-dos and everyone's plans; Stop asks, Done doesn't.

## Decisions
(Filled in when Gabriel answers.)
