# Screens, routes and flows

## Routes (Expo Router)

| Screen | Route | Presentation | Spec |
| --- | --- | --- | --- |
| OC-Home (OC-HomeV2 since spec 096) | `/` | tab | 028, 096 (activity card: 026) |
| OC-Recipes | `/recipes` | tab | 006 |
| OC-Filters | `/recipes/filters` | sheet | 007 |
| OC-Recipe | `/recipes/[id]` (`?tab=ingredients`) | stack | 008 |
| OC-RecipeSteps | `/recipes/[id]?tab=steps` | stack (same screen, Steps tab) | 009 |
| OC-Cook | `/recipes/[id]/cook` (`?step=`, `&start=new` or `&start=over`) | full-screen modal | 012, 051 |
| OC-CookDone | over Recipes or the recipe page, no route of its own | sheet | 051 |
| OC-ScaleIng | `/recipes/[id]/scale` | sheet | 013 |
| OC-Units | `/recipes/[id]/convert` | sheet | 013 |
| (retired) OC-RecipeSettings | `/recipes/[id]/settings` redirects to `/recipes/[id]/edit?section=details&focus=this-recipe` | — | 027, 051 |
| OC-Share | `/recipes/[id]/share` | sheet | 019 |
| OC-SharedView | `/r/[token]` (public, no tab bar) | page | 019 |
| OC-EditBasics | `/recipes/new` · `/recipes/[id]/edit?section=details` (`&focus=this-recipe` scrolls to This recipe, for the retired settings route) | full-screen modal | 014, 051 |
| OC-EditIngredients | `…/edit?section=ingredients` | same modal | 015 |
| OC-EditSteps | `…/edit?section=steps` | same modal | 016 |
| OC-EditVariants | `…/edit?section=variants` | same modal | 017 |
| OC-Delete | dialog over the edit modal | dialog | 018 |
| OC-AddGroceries | `/recipes/[id]/add-to-groceries` | sheet | 022 |
| OC-Groceries | `/groceries`: a tab from 600; below 600 a page over Lists (see Lists below) | tab | 020, 021, 105 |
| OC-ShareGroceries | `/groceries/share` | sheet | 072 |
| OC-SharedGroceries | `/g/[token]` (public, no tab bar) | page | 072 |
| OC-Menu (layout retired by 100: OC-MenuV2 below; its Recently deleted copy stays) | `/menu` | tab | 029 |
| OC-Connect | `/settings/ai` | stack | 025 |
| OC-Timers | `/timers` | stack (reachable from anywhere) | 011 |
| AI activity | `/activity` (Home › "See all activity") | stack, not designed: OC-Activity.md | 026 |
| OC-Reminders | `/reminders` (Home › To-dos button and "See all … to-dos", the calendar; `?open={id}` opens that reminder's drawer, OC-ReminderDrawer; `?mine=1` opens it on Mine, spec 096) | stack | 057, 059, 096 |
| OC-ReminderEdit | `/reminders/new` (Home › Reminders card "+", the Reminders screen's "+" and empty state) · `/reminders/{id}/edit` (the drawer's "Edit"; `?focus=notes` from "+ Add a note") | sheet | 057 |
| "Add a link" (OC-NoteEditor) | over OC-CalAdd and OC-ReminderEdit, from the notes toolbar's Link button; no route of its own | sheet | 074 |
| Recently deleted | `/settings/deleted` | stack, not designed: list per spec 018 | 018 |
| Sign in | `/welcome` (public, no tab bar) | page, not designed: OC-Welcome.md | 003 |
| Sign-in link | `/auth/callback` (public) | page, not designed: OC-Welcome.md | 003 |
| Sign-in email link | `/auth/confirm` (public; opens the iPhone app) | page, not designed: OC-Welcome.md | 045 |
| (retired) Set up your family | `/welcome/family` redirects to `/onboarding` | — | 003, 084 |
| Join | `/join/[token]` (public, no tab bar) | page, not designed: OC-Welcome.md | 003 |
| Approve access | `/oauth/consent?authorization_id=…` (public, no tab bar) | page, not designed: OC-Connect.md › Approve access | 023 |

## Main flows

1. **Find and cook.** Home or Recipes → tap a recipe → Recipe (adjust Servings, Version) → a step in the Steps tab, or "Start recipe" → Cook → Next … "Done cooking" → back to Recipe with the Done toast (OC-CookDone). ✕ leaves cooking mode with the cook still in progress: Recipes lists it under "In progress", and the recipe page's main button reads "Resume · step {k}".
   - **Pick up or finish a cook.** Recipes › In progress card, or the recipe page's in-progress card: Resume → Cook at its step; Done → toast "{recipe} is done!" with "Undo"; Cancel → toast "Cancelled" with "Undo". "Start recipe" while someone's cooking it → sheet "Resume {member}'s" or "Start over".
2. **Shop for a recipe.** Recipe → cart button ("Add to groceries") → AddGroceries (untick what you have) → "Add N items" → success → "See the list" → Groceries.
3. **Timers.** Any timed step → "Start timer" → pill appears on every screen → tap the pill → Timers. With nothing running: Menu › Timers tile.
4. **Scale or convert.** Recipe → "…" next to Servings → panel → "Scale by an ingredient" (ScaleIng → "Apply to recipe" → Recipe) or "Unit converter" (Units → close → Recipe).
5. **Create.** Recipes → "New" → EditBasics → "Next: Ingredients" → EditIngredients → "Next: Steps" → EditSteps → "Next: Variants" → EditVariants → "Save recipe" → Recipe.
6. **Edit and delete.** Recipe → "Edit recipe" (pencil in the top bar) → Edit modal at Details → … → Save. To delete: Details › This recipe → "Delete recipe" → Delete dialog → "Delete recipe" → Recipes, with a StatusBanner "Recipe deleted · Undo". The recipe's own settings (screen, scale, thermometer) are in This recipe too; units are each member's (Menu › Language & display).
7. **Share.** Recipe → share icon → Share → "Copy link" → friend opens `/r/[token]` → SharedView. The grocery list: Groceries → share icon → ShareGroceries → "Create link" → friend opens `/g/[token]` → SharedGroceries. A list (spec 106): Lists → row ⋮ → Share, or the list's share icon → Share “{name}” → "Copy link" (it makes the link) → friend opens `/l/[token]` → the shared list.
8. **Connect AI.** Menu → "AI assistants" → Connect → "Connect" on an assistant → guided sheet (spec 025). In the assistant, adding Our Cocon opens Approve access (`/oauth/consent`; signed out, sign in first and come back) → "Allow" → back to the assistant.
9. **Start and invite.** Sign in → (first time) onboarding (see Onboarding below) → Home. Menu → "Family" → "Invite someone" → share sheet → the invitee opens `/join/[token]` → signs in → "Join {family}" → Home.
   Signed out, every page except Sign in, the sign-in link, Join, a shared recipe, event, grocery list or list (`/r`, `/e`, `/g`, `/l`) and Approve access goes to Sign in.

## Entry points not drawn on the canvas

- **Recently deleted:** a pushed list screen built from the TopBar ("Back to Menu", title "Recently deleted", spec 050) and ListRow (title, sub-line "Deleted by Gabriel · 3 days ago · 27 days left", trailing "Restore" olive link). Tapping a row opens a sheet with "Restore" and "Delete now" (copy: OC-Menu.md › Recently deleted).

# Calendar — routes and flows

## Routes

| Screen | Route | Presentation | Spec |
| --- | --- | --- | --- |
| OC-CalMonth | `/calendar` (`?view=month`) | tab | 037 |
| OC-CalWeek | `/calendar?view=week&date=` | tab (same screen) | 038 |
| OC-CalDay | `/calendar?view=day&date=` | tab (same screen) | 039 |
| OC-CalAgenda | `/calendar?view=agenda` | tab (same screen) | 040 |
| Day sheet (OC-CalMonthSheet) | over `/calendar` (Month below 600; Week at every width, a centred card from 600), no route of its own. From 600 Month shows the selected day in a panel instead (spec 070) | sheet | 037, 070 |
| OC-CalAdd / OC-CalAddMore | `/calendar/new` (`?date=&slot=`, or `&time=HH:MM` from a long press in the week grid: Starts at that hour, one hour long) · `/calendar/[id]/edit` (`?date=` for one occurrence) | sheet | 041, 043 |
| OC-CalEvent | `/calendar/[id]` (`?date=` for one occurrence) | stack | 042 |
| OC-CalEventDelete | dialog over OC-CalEvent | dialog | 042 |
| OC-CalBusy | sheet over any calendar view | sheet | 043 |
| OC-CalSurprise | `/calendar/[id]` as the hidden person | stack | 043 |
| Event share | `/calendar/[id]/share` (sheet) · `/e/[token]` (public page) | sheet / page | 042 |
| OC-CalSettings (retired by 100: its settings are on Language & display and Times of day) | `/settings/calendar` (removed) | stack | 029, 100 |
| Add without app | sheet over `/settings/family` | sheet | 033 |

## Menu (specs 100–103)

Settings are grouped by who they affect (`design/ui/OC-MenuSettings.md`). From 960 wide, Menu and the selected page show side by side (spec 101).

| Screen | Route | Presentation | Spec |
| --- | --- | --- | --- |
| OC-MenuV2 | `/menu` (`/settings` redirects) | tab | 100 |
| OC-SettingsAccount | `/settings/account` | stack | 100 |
| OC-SettingsNotifV2 | `/settings/notifications` | stack | 100 |
| OC-SettingsDisplay | `/settings/display` | stack | 100 |
| Language (not drawn) | `/settings/language`, from Language & display | stack | 076, 100 |
| Time zone sheet (not drawn) | over `/settings/display` | sheet | 100 |
| OC-Connect + OC-ConnectClaude | `/settings/ai` (Claude's Connect sheet) | stack / sheet | 025, 100 |
| Connected calendars | `/settings/connected-calendars` (see below) | stack | 099 |
| OC-SettingsFamilyV2 | `/settings/family` | stack | 100 |
| OC-SettingsTimes | `/settings/times` | stack | 100 |
| OC-SettingsKitchen | `/settings/kitchen` | stack | 100 |
| OC-Plan · OC-PlanSubscribed · OC-PlanEnded | `/settings/plan` (`/plan/subscribe` redirects; a blocked write opens it as a sheet) | stack / sheet | 102 |
| OC-Help | `/settings/help` | stack | 103 |
| OC-HelpWrite | `/settings/help/write?topic=` | full-screen modal | 103 |
| Recently deleted | `/settings/deleted` | stack | 018 |
| Family check-ins · Free plans (admins) | `/settings/admin-checkins` · `/settings/admin-free-plans` | stack | 083, 095 |

Removed (spec 100 FR-013): `/settings/calendar`, `/settings/recipes`, `/settings/groceries`.

## Lists (specs 105–109)

On phones (< 600) Lists replaces the Groceries tab (spec 105) and Groceries is pinned first inside it, opening as a pushed screen; from 600 Groceries keeps its own tab beside Lists. Every list type uses the same tab, row ⋮ menu, List settings and share sheet (`design/ui/OC-Lists.md`). From 960 wide, the Lists column and the open list show side by side (spec 067 pattern).

| Screen | Route | Presentation | Spec |
| --- | --- | --- | --- |
| OC-Lists · OC-Lists-Medium · OC-Lists-Wide | `/lists` (tab) | tab | 105 |
| OC-ListsRowMenu · OC-ListsRowMenu-Medium | over `/lists`, from a row's ⋮ | sheet (popover from 600) | 105 |
| OC-Groceries | `/groceries` (a tab from 600; below 600 a pushed page over Lists at the same address, `(page)/groceries`; from 960 also `/lists/groceries`, beside the Lists column) | tab | 020, 105 |
| OC-ListNew (its list of kinds is replaced by OC-ListNewRecipes, 114) | `/lists/new` | sheet | 105 |
| OC-ListClassic · OC-ListClassicSeveral · OC-ListClassicNone · OC-ListClassic-Wide | `/lists/[id]` (classic) | stack | 105 |
| OC-ListClassicEdit | `/lists/[id]` (same screen, editing; `?edit=settings` from List settings) | stack | 105 |
| OC-ListSettings · OC-GiftSettings | `/lists/[id]/settings` | sheet | 105, 107 |
| OC-ListShare (retired by 115) | `/lists/[id]/share` | sheet (centred card from 600) | 106 (built) |
| Shared list (classic, gifts, movies) | `/l/[token]` (public, no tab bar, never the iPhone app) | page | 106 (classic, built), 108 (gifts, built), 109 |
| OC-Gifts | `/lists/[id]` (gift) | stack | 107 |
| OC-GiftItem | over `/lists/[id]` (gift), from an item | sheet (centred card from 600) | 113 |
| OC-GiftAdd | `/lists/[id]/gifts/new` · `/lists/[id]/gifts/[giftId]` | full-screen modal | 107 |
| OC-GiftChipInWays · OC-GiftChipInAdd | `/lists/[id]/chip-in` (picker as a sheet over it) | full-screen modal / sheet | 107 |
| OC-GiftGuest + OC-GiftGive (all steps) | `/l/[token]` (gift list), the sheet over it | page / sheet | 108 (built) |
| OC-Movies · OC-Movies-Medium | `/lists/[id]` (movies) | stack | 109 |
| OC-MovieDetail | `/lists/[id]/titles/[titleId]` | stack | 109 |
| OC-MovieFilters | over the movies list | sheet (popover from 600) | 109 |
| OC-MovieListsFollow · OC-MovieListsFollow-Medium · OC-MovieListsFollow-Wide | `/lists/follow` | stack | 112 (retired by 115) |
| OC-MovieListFollowPreview | `/lists/follow/[source]/[ref]` | stack | 112 (built) |
| OC-MovieAddToList | over a list to follow or a title page | sheet (centred card from 600) | 112 (built) |
| OC-MovieListFollowed | `/lists/[id]` (a followed movie list) | stack | 112 (built) |
| OC-MovieListFollowedSettings · OC-MovieListSettingsPublic (retired by 115) | `/lists/[id]/settings` (followed list · own movie list) | sheet | 112 (built) |
| OC-ListsFollowRow · OC-ListNewFollow | changed parts of `/lists` and `/lists/new` | tab · sheet | 112 (retired by 115) |
| Recently deleted (lists) | `/settings/deleted` | stack | 018, 105 |
| OC-ListsKinds · OC-ListNewRecipes | changed parts of `/lists` and `/lists/new` | tab · sheet | 114, 115 (built) |
| OC-RecipeListChoose · OC-RecipeListAuto | `/lists/new` steps 1 and 2; OC-RecipeListChoose also over `/lists/[id]` (recipe) | sheet | 114 (built) |
| OC-RecipeList · OC-RecipeList-Wide | `/lists/[id]` (recipe) | stack | 114 (built) |
| OC-RecipeListSettings | `/lists/[id]/settings` (recipe) | sheet | 114 (built) |
| OC-RecipeInLists · OC-RecipeAddToList | changed part of `/recipes/[id]` · over it | stack · sheet | 114 (built) |
| OC-RecipesListPill · OC-RecipesListPicked · OC-RecipesListPicker | changed parts of `/recipes` · over it | tab · sheet | 114, 115, 116 (built) |
| OC-SharedRecipeList | `/l/[token]` (recipe list), a recipe at `/l/[token]/recipes/[id]` | page | 114 (built), 115 |
| OC-ListShareChoice · OC-ListShareWish · OC-ListShareNotes · OC-ListShareGift | `/lists/[id]/share` (replaces OC-ListShare) | sheet | 115, 117 (built) |
| OC-ListsFollow · OC-ListsFollow-Medium · OC-ListsFollow-Wide | `/lists/follow` (OC-MovieListsFollow, its -Medium and -Wide, OC-ListsFollowRow and OC-ListNewFollow are retired) | stack | 115 (retired by 119) |
| OC-RecipeListFollowPreview · OC-WishListFollowPreview | `/lists/follow/[source]/[ref]` (recipe · wish list) | stack | 115 (built) |
| OC-RecipeFollowPreview | `/recipes/more/[ref]`, also from a list before following | stack | 115, 116 (built) |
| OC-RecipeFollowed · OC-RecipeFollowed-Wide | `/recipes/[id]` (a followed recipe) | stack | 115 (built) |
| OC-MoreRecipes · OC-MoreRecipes-Search · OC-MoreRecipes-Lists · OC-MoreRecipes-Wide | `/recipes/more` | stack | 116 (built) |
| OC-RecipesNoMatch | changed part of `/recipes` | tab | 116 (built) |
| OC-SharedNotesEdit · OC-SharedWishEdit · OC-ListEditedByGuest | `/l/[token]` (guest can edit) · `/lists/[id]` after a guest's change | page · stack | 117 (built) |
| OC-SharedRecipeEdit · OC-SharedMovieEdit | `/l/[token]` (movie or recipe list, can edit) | page | 120 (built) |
| OC-ListsSharedWithUs | `/lists`, a row opens `/lists/joined/[id]` (a recipe: `/lists/joined/[id]/recipes/[recipe]`) | tab · stack | 120 (built) |
| OC-NotifLockList · OC-NotifSettingsLists · OC-FollowedListNotif | Lock Screen · changed parts of `/settings/notifications` · `/lists/[id]/settings` (followed) | — · stack · sheet | 118 (built) |
| OC-FindListsRow · OC-ListNewFollowKind | changed parts of `/lists` and `/lists/new` (replace OC-ListsKinds' follow row and OC-ListNewRecipes' follow row) | tab · sheet | 119 (built) |
| OC-FindListsAsk · OC-FindListsAsk-Medium | over `/lists` | sheet (popover from 600) | 119 (built) |
| OC-FindRecipeLists · OC-FindRecipeLists-Wide · OC-FindMovieLists · OC-FindMovieLists-Medium · OC-FindWishLists | `/lists/follow?kind=recipe`, `movie` or `gift` (no kind: `/lists`) | stack | 119 (built) |

Public list card (OC-MovieListSettingsPublic) is retired since 115: the choice is in the share sheet.

Places (spec 110) was removed on 2026-12-18: places and trips will be their own app.

Built (105): the Groceries tab is hidden below 600 only (TabBar's five-tab order there is retired by 105); OC-Groceries stays the screen's source.

## Connected calendars (specs 097–099)

Not drawn: `design/ui/connected-calendars-ui.md` is binding. Menu row in Just for you since spec 100.

| Screen | Route | Presentation | Spec |
| --- | --- | --- | --- |
| Connected calendars (list, empty state) | `/settings/connected-calendars` (Menu › Just for you › "Connected calendars") | stack | 099 |
| New calendar (4 steps: Name, Whose plans?, What to include, Add it to your calendar) | `/settings/connected-calendars/new` (`?step=1…4`) | full-screen modal | 099 |
| Manage a calendar | `/settings/connected-calendars/[id]` | stack | 099 |
| Reset link? / Delete this calendar? | over Manage, no route of their own | dialog | 099 |
| Add to calendar (one Plan) | action on OC-CalEvent (`/calendar/[id]`), downloads that Plan's `.ics` | action | 098, 099 |

**Send Plans to another calendar.** Menu → "Connected calendars" → "New calendar" → Name → Whose plans? → What to include → "Create calendar" → Add it to your calendar (Google · Outlook · Apple · Other) → "Done" → the list. A row → Manage (changes save at once, toast "Saved"; Reset link or Delete calendar ask first). OC-CalEvent → "Add to calendar" → the phone's or computer's calendar.

## Larger screens (specs 063–070)

No new routes: every screen keeps its route and gets new layouts from 600 px and 960 px wide (`design/ui/OC-LargeScreens.md`).
- From 960 px, `/recipes/[id]` shows the Recipes list beside the recipe (spec 067). Choosing another recipe in the list swaps the recipe and updates the URL without a push; the back button is hidden. `/recipes` alone shows the list.
- From 600 px, sheets open as a popover (menus) or a centred card (flows) instead of a bottom sheet, on the same routes (spec 065). Month's day sheet doesn't open there: the selected day shows inline (spec 070). Tapping a day in Week still opens the day sheet, as a centred card.

## Flows

1. **Check today.** Home (spec 096) → Today's plans → tap a row or a multi-day line → OC-CalEvent (someone else's private plan: OC-CalBusy); "See all … plans" or the Plans button → the agenda at today (`/calendar?view=agenda&from=home`); the To-dos button or "See all … to-dos" → `/reminders?mine=1`; To buy → Groceries.
2. **Scan and drill in.** Calendar tab → Month (scroll through months) → tap a day (Month, or Week since 058) → day sheet → tap an event → OC-CalEvent, or "+" → OC-CalAdd for that day. From 600 (spec 070): Month pages a month at a time and a tapped day opens in the panel under (or, from 960, beside) the grid; Day view's mini month and "Coming up" (from 960) open another day in Day view.
3. **Quick add.** "+" anywhere → type title → Today → Evening → Save → toast with Undo.
4. **Add with details.** OC-CalAdd → More options → Who, Repeat, Where, "Who takes James?" → Save.
5. **Edit, move, delete.** OC-CalEvent → Edit (repeating: "This event only" / "All future events") → Save; Delete → dialog → toast "Event deleted · Undo".
6. **Private / surprise.** OC-CalAdd → More options → Who can see it → Private (others see OC-CalBusy) or Surprise (the hidden person sees OC-CalSurprise).
7. **Browse weeks and days.** Week or Day → swipe left/right or ‹ › → "Today" to come back.
8. **By AI.** "Add James's baby music class every Saturday morning" → `create_event` → appears live, "Added via Claude".

# Feedback check-ins — routes and flows (specs 079–083)

UI doc: `design/ui/feedback-surveys-ui.md`.

| Screen | Route | Presentation | Spec |
| --- | --- | --- | --- |
| OC-Checkin | `/checkin/[instanceId]` (`?entry=push` or `?entry=email` from a push or the email; `?preview=feature.scenario` for the admin preview at `/checkin/preview`, nothing saved, app admins only) | full-screen modal; centred card from 600 (spec 065) | 082 (preview: 083) |
| OC-CheckinDone | same route, after "Send" | same modal | 082 |
| Check-in ⋮ menu | sheet over Home, Reminders or the calendar, from the ⋮ on the check-in row; no route of its own | sheet (menu) | 082 |
| OC-FoundersInvite | sheet over the current screen on app open (after the family's 7th day, never in cooking mode); no route of its own | sheet | 080 |
| Founders' circle row | Menu › Plan (`/settings/plan`, spec 102; Family until 102 ships), founders only; "Leave the circle" → dialog | stack (row) / dialog | 080 |
| OC-AdminCheckins | `/settings/admin-checkins` (Menu › Admin › "Family check-ins", app admins only) | stack | 083 |

## Flows

1. **Answer a check-in.** Home › Reminders card › check-in row (or the push, or "Answer in the app" in the email) → OC-Checkin → Next … "Send" → OC-CheckinDone → "Back to home". × saves and goes back; reopening resumes at the next question.
2. **Later or skip.** Check-in row › ⋮ → "Later" (snooze choices) or "Skip" → toast "Skipped. See you next time." with Undo.
3. **Join the circle.** App open → OC-FoundersInvite → "Join the circle" (or "Not now", which hides it for good; Menu › Plan keeps "Join the Founders' circle" while places are left). Leave: Menu › Family › Founders' circle → "Leave the circle" → dialog.
4. **Admin.** Menu › Admin › Family check-ins → pause, cadence, "Ask these next", channels → "Send a check-in now", "Preview a form" → OC-Checkin in preview, or "Reset our check-in history" → dialog.

# Onboarding — routes and flows (specs 084–089)

UI doc: `design/ui/OC-Onboarding.md`. No tab bar, no app header. From 600 px a centred column, from 960 px a step panel beside the step (spec 089); same routes.

| Screen | Route | Presentation | Spec |
| --- | --- | --- | --- |
| OC-Onboarding-Welcome | `/onboarding` (signed in, no member row) | page | 084 |
| OC-Onboarding-AboutYou | `/onboarding/about-you` (create, step 1 of 6) | page (push) | 084 |
| OC-Onboarding-NameCocon | `/onboarding/name-cocon` (step 2 of 6; creates the family) | page (push) | 084 |
| OC-Onboarding-Settings | `/onboarding/settings` (step 3 of 6) | page (push) | 085 |
| OC-Onboarding-Assistant | `/onboarding/assistant` (step 4 of 6, optional) | page (push) | 087 |
| OC-Onboarding-Plan | `/onboarding/plan` (step 5 of 6, optional, create only) | page (push) | 088 |
| OC-Onboarding-Invite | `/onboarding/invite` (step 6 of 6, create only) | page (push) | 086 |
| OC-Onboarding-JoinCode | `/onboarding/join` (join, step 1 of 4; `?code=` from a link) | page (push) | 084, 086 |
| OC-Onboarding-JoinAboutYou | `/onboarding/about-you` on the join path (step 2 of 4) | page (push) | 084 |
| OC-Onboarding-JoinSettings | `/onboarding/join-settings` (step 3 of 4) | page (push) | 085 |
| OC-Onboarding-JoinAssistant | `/onboarding/join-assistant` (step 4 of 4, optional) | page (push) | 087 |
| OC-Onboarding-JoinDone | `/onboarding/join-done` (You're in) | page | 084 |
| Invite link | `/join/[token]` (public, no tab bar; already exists, spec 003): keeps the token through sign-in, then opens `/onboarding/join` with the code filled | redirect | 084, 086 |

## Flows

1. **Create a Cocon.** Sign in (first time, no family) → Welcome → "+ Create our Cocon" → About you → Name your Cocon ("Create The {name} Cocon" creates the family) → Settings ("Looks good") → Assistant (Connect, later or Skip) → Plan → Invite ("Send invite" or "Done for now, open our Cocon") → Home.
2. **Join with a code.** Welcome → "Join my family's Cocon" → Join (6 digits; the invite card shows on the 6th) → "Join the {family} Cocon" → About you → Your settings → Assistant → You're in → "Open our Cocon" → Home.
3. **Join with a link.** Open `/join/[token]` → sign in → Join with the code filled and the card showing (Welcome skipped) → same as flow 2. Already in a family: "You're already in the {family} Cocon. One Cocon per person for now." → "Open my Cocon".
4. **Come back later.** Close the app mid-way → reopen on any device → the saved step. Once finished, onboarding never shows again.
