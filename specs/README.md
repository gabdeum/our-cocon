# Our Cocon — V1 specs

Our Cocon is a household app; V1 builds three modules — recipes, groceries and the shared calendar — plus the shared foundation (accounts, family, sync, MCP, Home, Menu). There are 48 specs, plus `032-later`, the living list of deferred tasks. Shared rules (stack, design system, accessibility, quantities, security, project-wide decisions) live once in `specs/constitution.md`; the specs reference it instead of repeating it. Every spec is Ready: there are no open questions.

## What Claude Code reads for each spec

| What | Where | Gives |
| --- | --- | --- |
| Project rules | `CLAUDE.md`, `specs/constitution.md` | Stack, conventions, decisions |
| The spec | `specs/NNN-*/spec.md` | What to build, rules, acceptance tests |
| UI spec per screen | `design/ui/<Screen>.md` | Exact copy, states not drawn, interactions |
| Screen source | `design/screens/<Screen>.dc.html` | Exact structure and labels as designed |
| Flows and routes | `design/flows.md` | Where every button goes |
| Design system | `design/system/` (README.md first) | How every component looks |

Screens are binding (constitution III): structure and wording must match the UI spec and screen source.

## How to run a spec with Claude Code

1. Once: copy `CLAUDE.md`, `.claude/`, `specs/` and `design/` into the repo root.
2. For each spec in build order, start a fresh Claude Code session on a branch named like the spec folder (e.g. `008-recipe-page-ingredients`).
3. Switch to plan mode (Shift+Tab) and type `/build-spec 008` (the spec number). The skill tells Claude exactly what to read, so the session stays small.
4. Read the plan. Approve it, or say what to change. It then builds, runs `pnpm check`, the review subagents and updates the spec's Changelog.
5. Check the screens against `design/screens/` in the browser, merge, and move to the next spec.

## Claude Code setup in `.claude/`

| File | Does |
| --- | --- |
| `settings.json` | Blocks reading `.env` and key files, and destructive commands (force push, `rm -rf`, remote DB push/reset); allows the quiet check commands without prompting |
| `hooks/check-file.sh` | After every edit: lint and type-check that file's package, silent when clean, errors only otherwise |
| `agents/security-reviewer.md` | Security pass for auth, RLS, share links, MCP and user data changes |
| `agents/reviewer.md` | Checks the build against the spec, screens, copy and events (runs on a cheaper model) |
| `skills/build-spec`, `add-component`, `add-table` | Repeated workflows, so they're never re-explained |

No MCP servers are configured for Claude Code; add one only when a spec needs it.

## Build order

| Order | Spec | Needs | Screens |
| --- | --- | --- | --- |
| 1 | 001 Project scaffold and environments | — | — |
| 2 | 002 Design system package and app shell | 001 | TabBar |
| 3 | 003 Accounts and family | 001, 002 | OC-SettingsFamily |
| 4 | 004 Data model, security and sync | 003 | — |
| 5 | 031 Ingredient catalog | 004 | — |
| 6 | 005 Quantity engine | 001, 031 | — |
| 7 | 006 Recipe list and search | 002, 004 | OC-Recipes |
| 8 | 007 Recipe filters | 006 | OC-Filters |
| 9 | 008 Recipe page: header, version, servings, ingredients | 005, 006 | OC-Recipe |
| 10 | 009 Recipe page: steps | 008 | OC-RecipeSteps |
| 11 | 010 Timers engine | 002 | — |
| 12 | 011 Timer pill and Timers screen | 010 | TabBar, OC-Timers |
| 13 | 012 Cooking mode | 009, 010 | OC-Cook |
| 14 | 013 More options: scale, scale by ingredient, converter | 005, 008 | OC-Recipe, OC-ScaleIng, OC-Units |
| 15 | 014 Recipe form: details | 004 | OC-EditBasics |
| 16 | 015 Recipe form: ingredients | 005, 014, 031 | OC-EditIngredients |
| 17 | 016 Recipe form: steps | 009, 015 | OC-EditSteps |
| 18 | 017 Variants | 016 | OC-EditVariants, OC-RecipeSettings |
| 19 | 018 Delete and Recently deleted | 014 | OC-Delete |
| 20 | 019 Share as view-only link | 009 | OC-Share, OC-SharedView |
| 21 | 020 Shared grocery list | 004, 031 | OC-Groceries |
| 22 | 021 Store profiles: need vs. buy | 005, 020, 031 | OC-Groceries, OC-SettingsGroceries |
| 23 | 022 Add from a recipe | 008, 020, 021 | OC-AddGroceries |
| 24 | 023 MCP server: recipes | 004, 005, 017 | — |
| 25 | 024 MCP server: groceries and permissions | 022, 023 | — |
| 26 | 025 AI connections screen | 023 | OC-Connect (the "Add & change events" row comes with 044) |
| 27 | 026 AI activity and undo | 024 | OC-Home |
| 28 | 027 Recipe settings and family defaults | 009, 012 | OC-RecipeSettings, OC-SettingsRecipes |
| 29 | 033 Family members without the app, and member colors | 003 | OC-SettingsFamily, OC-Home (avatars) |
| 30 | 034 Calendar engine package | 001, 033 | — |
| 31 | 035 Events: data model, security and sync | 004, 033, 034 | — |
| 32 | 036 Tab bar v2 and calendar header | 002, 034 | TabBar, CalHeader |
| 33 | 037 Calendar — month view | 035, 036 | OC-CalMonth |
| 34 | 038 Calendar — week view | 035, 036 | OC-CalWeek |
| 35 | 039 Calendar — day view | 035, 036 | OC-CalDay |
| 36 | 040 Calendar — agenda view | 035, 036 | OC-CalAgenda |
| 37 | 041 Add and edit an event | 033, 034, 035 | OC-CalAdd, OC-CalAddMore |
| 38 | 042 Event detail, checklist, duplicate, share and delete | 019, 035, 041 | OC-CalEvent, OC-CalEventDelete |
| 39 | 043 Private and surprise events | 035, 041, 042 | OC-CalAddMore, OC-CalBusy, OC-CalSurprise |
| 40 | 044 MCP server — calendar tools and permission | 023, 024, 025, 035 | OC-Connect |
| 41 | 028 Home (all modules) | 020, 026, 033, 035, 041 | OC-Home, CalCard, OC-CalCardWeek, OC-CalCardEmpty |
| 42 | 029 Menu (apps and settings) and the settings pages | 018, 021, 025, 027, 033, 034, 036 | OC-Menu, OC-SettingsFamily, OC-SettingsGroceries, OC-CalSettings |
| 43 | 030 Accessibility and hints pass | all | all |
| 44 | 045 iPhone sign-in (email link that opens the app, Google, Apple) | 003, iOS release setup | OC-Welcome |
| 45 | 046 Notifications foundation, permission and settings | 003, 029 | OC-NotifAsk, OC-SettingsNotif, OC-SettingsNotifOff, OC-Menu |
| 46 | 047 Timer-done alerts when the app is closed | 010, 011, 046 | OC-NotifLockDone |
| 47 | 048 Timers on the Lock Screen and in the Dynamic Island | 010, 011, 046, 047 | OC-NotifLockTimer, OC-NotifIsland, OC-NotifLockDone |
| 48 | 049 Event reminders on the phone | 033, 035, 041, 043, 046 | OC-NotifLockReminders, OC-SettingsNotif |
| 49 | 050 One top bar for every pushed screen | 002, and every screen it lists | OC-Recipe, OC-RecipeSettings, OC-Timers, OC-Cook, OC-CalEvent, OC-CalEventDelete, OC-CalSurprise, OC-CalSettings, OC-Connect, OC-SettingsFamily, OC-SettingsRecipes, OC-SettingsGroceries, OC-SettingsNotif |
| 50 | 051 Recipes review: cooking in progress, ingredient detail, source, actions | 004, 006, 008, 012, 014, 015, 020, 022, 023, 027, 031 | OC-Recipes, OC-Recipe, OC-RecipeWide, OC-Cook, OC-CookDone, OC-EditBasics, OC-EditIngredients, OC-AddGroceries, OC-Groceries |
| 51 | 053 Calendar and notifications review: title suggestions, event page, Today, multi-day events, one notification, activity paging | 002, 004, 026, 028, 035, 036, 037, 041, 042, 050 | OC-CalAdd, OC-CalEvent, OC-CalMonth, CalHeader, OC-Activity, Toast |
| 53 | 055 Assistants fill in what they can (estimates, times, seasons, ingredient details) | 023, 044 | — |
| 52 | 054 Links open the iPhone app (any page, the web app without it) | 003, 019, 042, 045 | OC-Welcome |
| 54 | 056 Reminders: data and rules | 033, 034, 035 | — |
| 55 | 057 Reminders screens: Home card, Reminders list, drawer, create/edit | 056, 028, 036 | OC-HomeReminders, OC-Reminders, OC-ReminderDrawer, OC-ReminderEdit |
| 56 | 058 Reminders in the calendar | 056, 057, 039, 040 | OC-CalAgendaReminders |
| 57 | 059 Reminder notifications | 056, 046, 049 | OC-NotifLockTodo, OC-SettingsNotif |
| 58 | 060 Reminder tools for AI assistants | 056, 044, 026 | OC-Connect |
| 59 | 061 Timer alarms that always ring (iOS 26) | 047, 048 | OC-NotifLockDone |
| 60 | 062 Timers from cooking mode | 011, 012 | OC-Cook |
| 61 | 063 Responsive foundation: layout tiers, spacing, iPad support | 002, 036 | OC-LargeScreens (UI doc) |
| 62 | 064 Navigation on larger screens: tab bar, then side rail | 063, 036, 011 | OC-NavResponsive |
| 63 | 065 Bottom sheets on larger screens: popover or centred card | 063, 002 | OC-SheetPopover, OC-SheetCard |
| 64 | 066 Cooking mode on larger screens | 063, 065, 012, 010, 011, 062 | OC-CookResponsive |
| 65 | 067 Recipe page and recipe list on larger screens | 063, 064, 065, 006, 008, 009, 012, 051 | OC-RecipeResponsive |
| 66 | 068 Home on larger screens | 063, 064, 028, 057 | OC-HomeResponsive |
| 67 | 069 Groceries on larger screens | 063, 064, 065, 020, 021, 052 | OC-GroceriesResponsive |
| 68 | 070 Calendar on larger screens: month, week, day | 063, 064, 065, 036, 037, 038, 039, 058 | OC-CalendarResponsive |
| 69 | 071 Travelling to another time zone | 029, 034, 049, 056, 059 | OC-TravelTimeZone (not drawn) |
| 70 | 072 Share the grocery list by link | 019, 020, 021, 022 | OC-ShareGroceries, OC-SharedGroceries (not drawn) |
| 71 | 073 Basic formatting in event and reminder notes | 042, 053, 056, 057 | OC-NoteMarkdown (UI doc: note-formatting-ui.md) |
| 72 | 074 Formatting toolbar in the notes editor | 073, 041, 057 | OC-NoteEditor |
| 73 | 075 Tick checklist items in the drawer, and retire the event checklist | 073, 074, 041, 042, 044, 056, 057 | OC-NoteMarkdown, OC-CalEvent, OC-CalAdd |
| 74 | 076 The app in French and Spanish | all screen specs, 046–049, 056–060 | All screens (copy translated from en.ts); Language settings page (not drawn) |
| 75 | 078 The ingredient catalog in French and Spanish | 031, 076 | None |
| 76 | 077 Translations and catalog editor (`pnpm translations`) | 076, 078 | None (local developer tool) |
| 77 | 079 Feature usage tracking | 003, 033, 023, 024, 044, 060 | None |
| 78 | 080 Founders' circle (join, invite sheet, leave) | 079, 003, 029, 065 | OC-FoundersInvite, OC-SettingsFamily (UI doc: feedback-surveys-ui.md) |
| 79 | 081 Feedback modules and question selector | 079, 080 | None |
| 80 | 082 Check-in form and check-in reminder | 081, 046, 054, 056, 057, 058, 059, 065 | OC-CheckinReminderRow, OC-Checkin, OC-CheckinDone |
| 81 | 083 Check-in email, admin override and results | 082, 029 | OC-CheckinEmail, OC-AdminCheckins |
| 82 | 084 Onboarding flow (create or join a Cocon) | 003, 029, 033, 076 | OC-Onboarding-Welcome, -AboutYou, -NameCocon, -JoinCode, -JoinAboutYou, -JoinDone (UI doc: OC-Onboarding.md) |
| 83 | 085 Settings pre-filled from the device | 084, 003, 021, 027, 029, 071, 076 | OC-Onboarding-Settings, OC-Onboarding-JoinSettings |
| 84 | 086 Invite code and link, valid 24 hours | 084, 003, 033, 054 | OC-Onboarding-Invite, OC-Onboarding-JoinCode |
| 85 | 087 AI assistant step (create and join) | 084, 025 | OC-Onboarding-Assistant, OC-Onboarding-JoinAssistant |
| 86 | 088 Free trial explainer and founding families | 084, 080, 081–083 | OC-Onboarding-Plan |
| 87 | 089 Onboarding on larger screens | 084–088, 063 | OC-Onboarding-Wide-*, OC-Onboarding-Medium-JoinCode |
| 88 | 090 Website (ourcocon.com) | 001, 045, 083 | OC-Web-Home, -Support, -Contact, -Privacy, -Terms, -Header, -Footer (UI doc: web-site.md) |
| 89 | 091 MCP server ready for the AI directories | 001, 023, 024, 025, 044, 060, 079 | — |
| 90 | 092 App Store readiness (owner account deletion, privacy manifest, relay email) | 003, 029, 033, 045, 046 | OC-SettingsFamily (UI doc: web-site.md § 2) |
| 91 | 093 Reviewer demo families | 003, 023, 033, 035, 056, 079–083, 088 | OC-Welcome (password field, described in the spec) |
| 92 | 095 Free period and family subscription (before the App Store submission) | 004, 046, 080–083, 088, 090, 092, 093 | Settings › Plan, Paywall, banners (described in the spec; the Plan page and the paywall are one page since 102) |
| 93 | 094 App Store and AI directory listings | 090, 091, 092, 093, 095 | — |
| 94 | 096 Home v2 (day sentence, quick buttons, Today's plans, My to-dos, recipe card, activity, "Plans"/"To-dos" naming, long-text styles) | 012, 020, 026, 028, 033–035, 040, 041, 043, 051, 056, 057, 062, 068, 076 | OC-HomeV2, OC-HomeV2Busy, OC-HomeV2Empty, OC-HomePlansCard, OC-HomeTodosCard, OC-HomeRecipeCard, OC-HomeRecipeStates (UI doc: OC-HomeV2.md) |
| 95 | 097 Outgoing calendars: data and Plan source (`outgoing_calendars`, selection rules) | 004, 023, 026, 033, 034, 035, 043, 044 | — |
| 96 | 098 Calendar feed endpoint (.ics feed and single-Plan .ics) | 097, 034, 035, 054, 073, 079, 091 | — |
| 97 | 099 Connected calendars screens and "Add to calendar" | 097, 098, 029, 042, 050, 065, 076, 096 | Menu row, Connected calendars, create flow, manage screen, OC-CalEvent action (UI doc: connected-calendars-ui.md; not drawn) |
| 98 | 100 Menu and settings grouped by who they affect (iPhone, medium) | 029, 025, 027, 033, 046, 050, 051, 059, 071, 076, 099 | OC-MenuV2, OC-MenuV2-Medium, OC-SettingsAccount, OC-SettingsNotifV2, OC-SettingsDisplay, OC-ConnectClaude, OC-SettingsFamilyV2, OC-SettingsTimes, OC-SettingsKitchen |
| 99 | 101 Menu split view on larger screens (960+) | 100, 063, 064, 065 | OC-MenuSplit, OC-MenuSplit-Plan |
| 100 | 102 Plan page with the subscription on it (paywall merged in) | 095, 080, 100 | OC-Plan, OC-PlanSubscribed, OC-PlanEnded |
| 101 | 103 Help & feedback (in-app "Write to us", support links, rate) | 090, 082, 100 | OC-Help, OC-HelpWrite |
| 102 | 104 Several reminders at once, as one notification | 046, 049, 059, 076 | none (OC-Notifications.md) |
| 103 | 105 Lists tab and classic lists (Lists replaces the Groceries tab, row ⋮ menu, New list, List settings, classic list as a Markdown note) | 018, 020, 036, 050, 063–067, 073–075, 076 | OC-Lists, OC-ListsRowMenu, OC-Lists-Medium, OC-ListsRowMenu-Medium, OC-Lists-Wide, OC-ListNew, OC-ListSettings, OC-ListClassic, OC-ListClassicSeveral, OC-ListClassicNone, OC-ListClassicEdit, OC-ListClassic-Wide (UI doc: OC-Lists.md) |
| 104 | 106 Share a list by link (`/l/[token]`, `shared-list` endpoint, classic list public view) | 105, 072, 054, 063 | OC-ListShare (UI doc: OC-Lists.md) |
| 105 | 107 Gift lists (gifts, add from a link, photo pick, settings, ways to chip in) | 105, 106, 014, 065 | OC-Gifts, OC-GiftAdd, OC-GiftSettings, OC-GiftChipInWays, OC-GiftChipInAdd |
| 106 | 108 Gift guest page (getting a gift, chipping in, notes after the event) | 106, 107 | OC-GiftGuest, OC-GiftGive, OC-GiftGiveShop, OC-GiftGiveShopBack, OC-GiftGiveShopTell, OC-GiftGiveChip, OC-GiftGiveMoney, OC-GiftGiveMoneyTell |
| 107 | 109 Movies & series lists (TMDB, free key for now; Watched eye, filters) | 105, 106, 065, 103 | OC-Movies, OC-Movies-Medium, OC-MovieDetail, OC-MovieFilters |
| 108 | 111 Lists in AI assistants (read and write tools for classic lists, gifts, movies) | 105–109, 024, 025, 026, 055, 073 | — |
| 109 | 112 Public movie lists, browsing and following (Cocon families and Trakt) | 109, 105, 103, 065, 067 | OC-MovieListsFollow, OC-MovieListsFollow-Medium, OC-MovieListsFollow-Wide, OC-MovieListFollowPreview, OC-MovieAddToList, OC-MovieListFollowed, OC-MovieListFollowedSettings, OC-MovieListSettingsPublic, OC-ListsFollowRow, OC-ListNewFollow (UI doc: OC-MovieListsFollow.md) |
| 110 | 113 Wish lists, tags and link previews that read more shops | 107, 108, 111, 023 | OC-Gifts, OC-GiftSettings, OC-GiftAdd, OC-ListNew, OC-GiftGuest |
| 111 | 114 Recipe lists (choose recipes, new ones added by themselves, the Lists pill on Recipes, "Notes") | 105, 106, 111, 051, 006, 007, 067 | OC-ListsKinds, OC-ListNewRecipes, OC-RecipeListChoose, OC-RecipeListAuto, OC-RecipeList, OC-RecipeList-Wide, OC-RecipeListSettings, OC-RecipeInLists, OC-RecipeAddToList, OC-RecipesListPill, OC-RecipesListPicker, OC-RecipesListPicked, OC-SharedRecipeList (UI doc for 114–118: OC-RecipeLists.md) |
| 112 | 115 Share a list: only with the link, or public (recipes, movies, wishes), Lists to follow for every kind | 114, 112, 106, 113, 019, 103 | OC-ListShareChoice, OC-ListShareWish, OC-ListShareNotes, OC-ListShareGift, OC-ListsFollow, OC-ListsFollow-Medium, OC-ListsFollow-Wide, OC-RecipeListFollowPreview, OC-RecipeFollowPreview, OC-WishListFollowPreview, OC-RecipeFollowed, OC-RecipeFollowed-Wide |
| 113 | 116 More recipes (search other families' recipes and lists) | 115, 006, 078 | OC-MoreRecipes, OC-MoreRecipes-Search, OC-MoreRecipes-Lists, OC-MoreRecipes-Wide, OC-RecipesNoMatch |
| 114 | 117 Let people with the link edit (Notes, wish lists) | 115, 106, 113, 073–075 | OC-SharedNotesEdit, OC-SharedWishEdit, OC-ListEditedByGuest |
| 115 | 118 Notifications for lists you follow | 115, 112, 046, 059, 104 | OC-NotifLockList, OC-NotifSettingsLists, OC-FollowedListNotif |
| 116 | 119 Find lists to follow, one kind at a time | 115, 105, 112, 065 | OC-FindListsRow, OC-FindListsAsk, OC-FindListsAsk-Medium, OC-FindRecipeLists, OC-FindRecipeLists-Wide, OC-FindMovieLists, OC-FindMovieLists-Medium, OC-FindWishLists, OC-ListNewFollowKind (UI doc: OC-FindLists.md) |
| 117 | 120 Shared lists in your cocon, movie and recipe lists edited by link | 117, 115, 114, 109, 106 | OC-SharedRecipeEdit, OC-SharedMovieEdit, OC-ListsSharedWithUs (UI doc: OC-RecipeLists.md) |
| — | 032 Later: deferred tasks, by priority | — | — |

Specs 001–027 finish recipes and groceries. The calendar (033–044) comes next; Home (028), the Menu (029) and the accessibility pass (030) are built last because they span every module. Phone notifications (046–049) follow, in that order, then the top bar (050) across every pushed screen.

032 is a living list, not built in one go: each task names the spec that does it (its plan picks it up), and every build adds, edits or removes its rows.

## Decisions

All 36 open questions are answered. The specs, UI specs and screens already reflect these; this list is the summary.

| # | Area | Decision |
| --- | --- | --- |
| 1 | Language | English, French and Spanish (spec 076). English is the source copy; each person picks a language or follows the device (was: English only in V1) |
| 2 | Backend | Self-hosted Supabase on Hetzner to start (staging, prod); portable to Supabase Cloud |
| 3 | Layout | Layout tiers by window width (spec 063): compact < 600 (phone layout, centred at max 560 on the web), medium 600–959, expanded ≥ 960; iPad supported (was: centred mobile layout on web, max 720 px) |
| 4 | Hosts | `app.`, `mcp.`, `api.ourcocon.com`; `-staging` suffix (`app-staging.`); development is local |
| 5 | CI | GitHub Actions: lint, type check, tests, dependency audit and secret scan on every push and PR |
| 6 | Theme | Light only |
| 7 | Accessibility | WCAG 2.2 AA |
| 8 | Sign-in | Email magic link and Google in V1; Apple added with the iPhone app (V2) |
| 9 | Roles | Everyone in the family can edit |
| 10 | Families | One family per person |
| 11 | Offline | Read-only banner; no queued edits |
| 12 | Cups | US cups only |
| 13 | Recipe sort | Most recently added first |
| 14 | Photos | Simple crop to the header shape |
| 15 | Parsing | Pasted lines in English, French or Spanish (spec 078; was: no French parsing in V1) |
| 16 | Variants | Change only ingredients and steps |
| 17 | Delete | Any family member; 30 days to restore |
| 18 | Timers | Personal, on your device |
| 19 | Background alerts | V2: timers 047 and 048, event reminders 049 |
| 20 | Timer sound | Soft kitchen-bell chime |
| 21 | Finish cooking | "Done cooking" logs it as cooked (spec 051; was "Just closes") |
| 22 | Home hero | Latest recipe; a calendar will replace it later |
| 23 | Share links | Last until you stop sharing |
| 24 | Shared view units | Opens in metric, with a Metric · Imperial toggle |
| 25 | Defaults | Per family; each recipe can change them, except units, which are each person's (spec 051) and switch for one visit in a recipe's "…" |
| 26 | Scale switch | Only affects your device |
| 27 | Account section | Built from existing components |
| 28 | Ticked groceries | Cleared only when "Clear done items" is pressed |
| 29 | Store profiles | US and EU; no UK in V1 |
| 30 | Catalog | English, French and Spanish names; each person sees their language (spec 078) |
| 31 | AI permissions | Per person, Allowed or Not allowed |
| 32 | AI deletes | No approval step; restorable for 30 days |
| 33 | Activity log | AI actions only |
| 34 | Assistant setup steps | Claude Code checks each assistant's current connection steps while building 025 |
| 35 | Reminder times | "Morning of" at 07:30 (or 1 hour before the start when it begins before 08:30); "1 day before" at 18:00 the evening before; family home time zone (spec 049 FR-002) |
| 36 | Reminder recipients | Account members on the event ("Everyone" = all of them); a member without the app → whoever takes them, or every account member while "Not decided yet"; "Others" → the creator; plus anyone who chose "All family events"; private events remind only their owner, surprises never the hidden person (spec 049 FR-003) |

Also settled: no pantry (every ingredient starts ticked in "Add to groceries"; untick what you have), and aisles, densities, piece sizes and pack sizes come from the ingredient catalog with family corrections (031).

## Calendar decisions

| # | Area | Decision |
| --- | --- | --- |
| C1 | Scope | Calendar V1 = views, quick add, recurrence, private/surprise, Home card, settings, MCP. Push reminders, external sync, meal-plan slots, holidays and natural-language add come later. |
| C2 | Privacy | Family (default), Private ("Busy" for others), Surprise (the hidden person sees a cover title, time, place and a note). Enforced in the database and in `@cocon/calendar`. |
| C3 | Roles | No kids role; everyone can edit (decision 9). Only the creator changes visibility. |
| C4 | Members | Members can be added without the app (managed by the family); "Who takes {name}?" appears only for them. |
| C5 | Colors | 8 member colors + Everyone (coral, brighter) + Others (light sand, person icon). Always with initials. Replaces the three avatar tones. |
| C6 | Who | "Everyone" and "Others" are always offered in the filter and the Who picker. Others needs no names. |
| C7 | Slots | Early morning, Morning, Lunch, Afternoon, Evening (18:00–22:00). No Night slot; later times use Custom. Family-wide; the owner edits. |
| C8 | Week start | Follows the device region; overridable per member. |
| C9 | Time labels | Slot name only when the event starts at the slot's start, otherwise its start time. Titles use the longest date format that fits (spec 034 FR-007): "October", "October 25 – 31", "Sunday, October 25" on a 390 px phone; years only outside the current year. |
| C10 | Month view | One continuous vertical scroll; sticky weekdays; multi-day events as pills over the grid; no ellipsis on chips. |
| C11 | Week / Day | Week = hour grid with side-by-side overlaps; Day = time-of-day bands; both swipe left/right. |
| C12 | Navigation | Tabs: Home · Calendar · Recipes · Groceries · Menu (Menu = Apps directory + Settings pages, spec 029); the selected tab is a fixed 132 px. |
| C13 | Deletes | Recently deleted for 30 days, plus a 5 s Undo toast. |
| C14 | Offline | Read-only, like the rest of the app (decision 11), except ticking: a tick is saved once the connection is back (2026-12-14, spec 020 changelog). |
| C15 | MCP | New permission "Add & change events", per member, default Allowed. |
| C16 | Home and Menu | Built last (028, 029) so they cover recipes, groceries and calendar in one pass. |

### Screens described in words only
These have no drawn screen; their UI spec is the source of truth: sign-in, set up a family and join (OC-Welcome.md), Recently deleted (flows.md), Connect and Manage sheets (OC-Connect.md), the "Add without app" sheet (OC-SettingsFamily.md), the event share sheet and page (OC-CalEvent.md). Your account is drawn on OC-SettingsFamily.

## Changelog
- 2026-11-02: Notifications: build order rows 45–48 (specs 046–049, after 045), decisions 35 (reminder times) and 36 (reminder recipients); decision 19 points to them.
- 2026-11-04: Build order row 49: spec 050, one top bar for every pushed screen (and the compact event page).
- 2026-11-12: Build order row 51: spec 053, Gabriel's calendar and notifications review (052 is the grocery review, on its own branch).
- 2026-11-12: Build order row 53: spec 055, assistants estimate instead of asking (054, links into the iPhone app, is row 52 on its own branch).
- 2026-11-12: Build order row 52: spec 054, links to any page open the iPhone app (Universal Links), the web app without it.
- 2026-11-15: Build order rows 54–58: Reminders, specs 056–060 (data and rules, screens, calendar, notifications, assistant tools), from the reminders design handoff.
- 2026-11-19: Build order rows 61–68: larger screens (iPad and wide web), specs 063–070, from the large-screens design handoff. Layouts only; 063 replaces decision 3's centred 720 px web layout when it ships.
- 2026-11-19: Decision 3 now the layout tiers (spec 063 shipped).
- 2026-11-27: Build order rows 71–73: note formatting, specs 073–075 (rendering, editor toolbar, ticking checklist items), from the note formatting design handoff.
- 2026-11-28: Build order rows 74–76: languages, specs 076, 078, 077 (the app and the catalog in French and Spanish, then the translations editor). Decision 1 updated.
- 2026-11-28: Decisions 15 and 30: French and Spanish parsing and catalog names (spec 078).
- 2026-11-29: Build order rows 77–81: feedback check-ins for the Founders' circle, specs 079–083 (usage tracking, the circle, question modules and selector, the form and its reminder, email and admin), from the feedback surveys handoff. Build plan: `specs/BUILD-PLAN-feedback-surveys.md`.
- 2026-11-30: Build order rows 82–87: onboarding, specs 084–089 (flow, device defaults, 24-hour invites, assistant step, plan explainer, larger screens), from the onboarding design handoff. Build plan: `specs/BUILD-PLAN-onboarding.md`.
- 2026-12-03: Build order rows 88–93: launch, specs 090–095 (website, MCP server for the directories, App Store readiness, reviewer demo families, subscription, listings), from the launch handoff, cut to what the repo lacked. Audit and decisions: `specs/LAUNCH-GAPS.md`.
- 2026-12-10: Build order row 94: Home v2, spec 096, from the Home v2 design handoff (cocon-home-v2-handoff-20261210, one spec replacing the six-part draft).
- 2026-12-13: Build order rows 95–97: send Plans to other calendars, specs 097–099 (data and selection rules, the .ics feed, the screens), from the calendar outbound handoff (cocon-calendar-outbound-handoff-20261213). Build plan: `specs/BUILD-PLAN-calendar-outbound.md`.
- 2026-12-13: Build order rows 98–101: Menu and settings by who they affect, specs 100–103 (Menu and settings pages, split view, Plan page, Help & feedback), from the menu settings handoff (cocon-menu-settings-handoff-20261213). Hand-off note: `specs/handoff/cocon-menu-settings-handoff-20261213.md`.
- 2026-12-15: Build order rows 103–109: Lists, specs 105–111 (Lists tab and classic lists, sharing by link, gift lists, the gift guest page, Movies & series, Places, assistant tools), from the Lists design hand-off (cocon-lists-handoff-20261215). Hand-off note: `specs/handoff/cocon-lists-handoff-20261215.md`. Decision C12 changes when 105 ships: the 4th tab is Lists.
- 2026-12-18: Spec 110 (Places) removed from the build order and the repo: places and trips will be their own app, later. Row 108 is now 111; build 109 next, then 111.
- 2026-12-19: Build order row 109: spec 112 (public movie lists, browsing and following), from the movie lists hand-off (cocon-movie-lists-follow-handoff-20261219). Spec 109 no longer waits for TMDB's answer: it starts with the free key. Hand-off note: `specs/handoff/cocon-movie-lists-follow-handoff-20261219.md`.
- 2026-12-24: Build order row 110: spec 113 (wish lists, tags, link previews that read more shops, assistants writing in the member's language), from Gabriel's feedback.
- 2026-12-29: Build order rows 111–115: recipe lists and sharing, specs 114–118 (recipe lists, public lists of every kind, More recipes, editing by link, notifications for followed lists), from the recipe lists and sharing hand-off (cocon-recipe-lists-sharing-handoff-20261229). Hand-off note: `specs/handoff/cocon-recipe-lists-sharing-handoff-20261229.md`.
- 2026-12-30: Build order row 116: spec 119 (find lists to follow, one kind at a time), from Gabriel's feedback (cocon-find-lists-by-kind-handoff-20261230). Hand-off note: `specs/handoff/cocon-find-lists-by-kind-handoff-20261230.md`.
- 2027-01-01: Build order row 117: spec 120 (shared lists in your cocon, movie and recipe lists edited by link), from Gabriel's request.
