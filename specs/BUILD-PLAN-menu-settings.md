# Build plan: Menu and settings by who they affect (specs 100–103)

The single source of truth for building the menu & settings hand-off. Read this first after a `/compact`, then carry on with the first unticked PR.

Approved by Gabriel on 2026-12-13: Q1 as he answered it, every other recommendation (Q2–Q12) accepted as written, and the 4-PR grouping. Nothing still open.

## Context
The Menu stops having one settings page per app. Settings are grouped by who a change affects: **Just for you** (Notifications, Language & display, AI assistants, Connected calendars, Your account) and **Whole family** (Family, Times of day, Kitchen & shopping). Plan gets the subscription on it, Help & feedback is new, and larger screens get a split view.

- Hand-off note: `specs/handoff/cocon-menu-settings-handoff-20261213.md` (PR #181, merged). Binding UI doc: `design/ui/OC-MenuSettings.md`.
- The 17 hand-off decisions are confirmed and not reopened here. The questions below are only about places where the specs meet the code as it is today.

## Rules for every PR
- **4 PRs, one per spec, in build order: 100 → 101 → 102 → 103.**
  - Each needs 100. 101 also changes how 102's Plan page and 103's Help page sit in the panel.
  - Each PR branches from `main` if the one before it has merged. If not, it branches from the previous PR's branch, and the PR says so.
  - Nothing is merged by Claude.
- **Build:** `/build-spec NNN`, `pnpm test <path>` while iterating, CI green on the PR (no local `pnpm check`). Then the `reviewer` subagent.
- **`security-reviewer`:** on 100 (migration, notifier), 102 (purchase flow) and 103 (a public Edge Function path, a new RPC, user data).
- **Paperwork for each PR:**
  - A Changelog line in the spec, including any change these answers make to it.
  - `032-later` updates.
  - New events listed in the PR.
  - Strings in en, fr and es through the `translate` skill, with the `pnpm translations` grouping (`scripts/translations/themes.ts`) updated for moved strings.
  - The PR and the final message end with "How to test on dev".
- **After each PR:** tick it here with the link and the decisions made, then `/compact` (or stop and tell Gabriel the next PR).
- **Releases:** no native package is added (Q11).
  - 100 has a migration and a notifier change, so the backend is released to prod before the JS update.
  - 101 and 102 are JS updates only.
  - 103 is an Edge Function deploy plus `EXPO_PUBLIC_APP_STORE_URL` in EAS `production` (Gabriel), then a JS update.

## Name check against the code
| Name in the specs | In the repo today | Plan |
| --- | --- | --- |
| Routes `/settings/account`, `display`, `times`, `kitchen`, `help`, `help/write` | Missing | New |
| `/settings/calendar`, `/settings/recipes`, `/settings/groceries` | Exist (`CalendarSettings`, `RecipesSettings`, `GroceriesSettingsPage`) | Removed in 100 (FR-013). The controls move into new page components; `GrocerySettings` stays for the Groceries tab sheet |
| `/settings/index` | Redirects to `/menu` (spec 029) | Kept |
| Family rename, Delete family, my colour, sign out, delete account | All in `FamilySettings.tsx` (546 lines), with their dialogs | Split into `AccountSettings` and `FamilySettings`. The dialogs and API calls are moved, not rewritten (FR-003) |
| Founders' circle row | On `FamilySettings` | Stays there in 100, moves to Plan in 102 |
| Times of day | In `CalendarSettings` (slot sheet, `slotProblem`) | Moves to a `TimesOfDaySettings` component, logic unchanged |
| Family time zone row | In `CalendarSettings`: `set_home_time_zone` (owner, first time) or `set_away_time_zone(…, 'family')` | Moves to Language & display as the per-person Time zone row; same behaviour as today (FR-008, Q1) |
| `ScopeTag` | Missing | New `packages/ui` component (`add-component` skill) |
| `RadioCard` (time zone sheet) | Exists in `packages/ui` | Reuse |
| `AppGrid` 3 columns from compact | Columns come from width (2 on a phone) | Add an optional `columns` prop (Q6) |
| "Nudge me until it's done" switch | **Doesn't exist**: one `todo_on` switch today | Nothing to drop. New label and hint only |
| `member_calendar_settings.quiet_enabled` | Missing | New column in 100 (`add-table` skill) |
| `family_quiet_hours()` | Used only by the app ("Notifies {name} at…"). The notifier's `todo.ts` and `checkin-pushes.ts` read `member_calendar_settings` directly | All three honour the switch (Q2) |
| Claude's `checkStep` | One shared `checkStep` for all assistants in `ConnectSheet` | Per-assistant step (Claude 2) |
| `menu_row_opened` | Missing; `settings_row_opened` exists | Q3 |
| `time_zone_set`, `plan_manage_opened`, `help_*` | Missing | New events |
| `Paywall` / `/plan/subscribe` | Opened by `openPaywall` (blocked writes, `PlanBanner`) and Plan's Subscribe; `paywall_viewed.source` includes `assistant` (MCP) | Q7 |
| Manage subscription | `store.manage()` → expo-iap `deepLinkToSubscriptions` | Q8 |
| `contact` Edge Function | Website only: refuses any Origin but the site, `verify_jwt = false` | Q9 |
| Next founders' check-in | No client-readable date: `checkin_due_families` works it out server-side from the last instance, the cadence (14 or `survey_overrides`) and pauses | Q10 |
| App build number and device model | `expo-device` and `expo-constants` installed; `expo-application` (build number) not | Q11 |
| `EXPO_PUBLIC_APP_STORE_URL` | Read by `lib/config.ts` (`appStoreUrl`); in `env.example` since 103 | Added in 103 (FR-006) |
| Terms / Privacy links | `TERMS_URL`, `PRIVACY_URL` in `@cocon/schemas` | Reuse (Menu footer, Plan legal) |
| Split view precedent | `SplitView` + `RouteRail` on pushed screens (recipe, Reminders, Timers; specs 064/067) | 101 reuses it (no new layout primitive) |

## Open questions (recommendation first)

**Q1. A family with no time zone yet (100 FR-008). Answered by Gabriel (2026-12-13): "it should work the same as today, but in a different place in the settings".**
- What members see is one time zone each: the row on Language & display shows the zone *your* times follow.
- Underneath, the code keeps the family's zone (`home_time_zone`, spec 071): what everyone's times follow unless they keep their own while travelling.
- **Plan, same as today:**
  - The first time (`home_time_zone` null), the owner's "This phone's time zone" sets it (`set_home_time_zone`, owner only, unchanged).
  - A non-owner sees the zone their times follow (the phone's), without a chevron, as today.
  - Once set: "This phone's time zone" → `set_away_time_zone` (071 "Keep my times"), and "The family's time zone" → clears your own.
- **No migration.**

**Q2. What "Pause at night" off covers (100 FR-010).** The notifier holds two kinds of push for quiet hours: to-do nudges (`todo.ts`) and founders' check-in pushes (`checkin-pushes.ts`).
- **Recommend:** off releases both, since the switch's hint says "To-dos wait until morning" and check-ins are reminders too.
- Implementation: `quietOf()` returns null and `reminderSendDue` / `quietEnd` treat null as "no quiet hours". `family_quiet_hours()` returns null hours for that member, so "Notifies {name} at …" shows the due time.
- Plan reminders and timers never waited, as today.

**Q3. Analytics: `menu_row_opened` vs `settings_row_opened`.** **Recommend:** replace `settings_row_opened` with `menu_row_opened` (its rows changed: `calendar`, `recipes`, `groceries`, `language` no longer exist on the Menu). Admin rows send `row: 'admin' | 'admin_free_plans'` with `scope: 'other'`, which adds 2 values to the spec's list. `menu_app_opened` stays as it is.

**Q4. Analytics: existing events.**
- `notification_settings_changed`: add `quiet_enabled` to `setting`, with value `on`/`off`.
- `calendar_settings_changed`: drop `home_time_zone` (replaced by `time_zone_set`).
- Units and language keep the events they already send.

**Q5. Branches.** This session must push to `claude/inspiring-pascal-pe07hv`.
- **Recommend:** PR 1 (100) on that branch.
- 101–103 on `101-menu-split-view`, `102-plan-page` and `103-help-and-feedback`, as the earlier build plans did. Your OK here counts as permission to push to them.

**Q6. Tile order on the Menu.** The UI doc lists Calendar, To-dos, Recipes, Groceries, Timers; `lib/apps.ts` has Calendar, Recipes, Groceries, Timers, To-dos.
- **Recommend:** the UI doc's order, 3 columns on a phone through a new `AppGrid` `columns` prop. It's layout, which the doc binds.
- The rail order is unchanged.

**Q7. The Plan page as a sheet (102 FR-005).** One route can't be both a pushed page (`/settings/plan`, from the Menu) and a sheet (from a blocked write).
- **Recommend:** both routes render one `PlanPage` component:
  - `/settings/plan` is pushed.
  - A modal route `/plan` (sheet from 600, full screen on a phone) is opened by blocked writes, with `?source=` kept for `paywall_viewed`.
  - `/plan/subscribe` redirects to `/settings/plan`, as the spec says.
  - `PlanBanner` pushes `/settings/plan`.
  - `paywall_viewed` gets `surface: plan_page | plan_sheet`.

**Q8. Manage subscription (102 FR-004).** The code already calls expo-iap's `deepLinkToSubscriptions`. **Recommend:** keep the existing call if it opens Apple's in-app sheet on iOS (I'll check expo-iap's source). Otherwise switch to expo-iap's `showManageSubscriptionsIOS`. Either way there's no new native package.

**Q9. The `contact` function from the app (103 FR-003).**
- The problem: the function refuses any request whose Origin isn't the website. The iPhone app sends no Origin, and the web app sends `app.ourcocon.com`.
- **Recommend:** a request carrying `Authorization: Bearer <user JWT>` takes the app path, whatever its Origin:
  - The function checks the token with Supabase Auth (`getUser`), and the account email comes from there.
  - Its CORS answer allows any origin and the `authorization` header. A bearer token is never sent automatically by a browser, so no other site can use it on someone's behalf.
  - The site path (no token) keeps its Origin check exactly as today.
- **Why:** no new server setting, no `infra/` change and no bootstrap.
- **Rate limit:** the same `contact_attempt` (5 an hour), keyed on the account email's hash.

**Q10. "Next check-in in {n} days" (103 FR-005).** The app can't read the cadence, pauses or overrides (admin-only).
- **Recommend:** a new `security definer` RPC `my_checkin_status()`. It is for founder families only (anyone else gets null) and returns `{ next_on, open_instance_id }`.
- `next_on` uses the same rule as `checkin_due_families`: the last instance's date + cadence, or joined + 3 days.
- When check-ins are paused (admin override), `next_on` is null and the row's title reads "Your family is a founder" (Plan's existing string) instead of a date.
- "Answer now" shows when `open_instance_id` is set (the member's own recipient row still pending or in progress) and opens `/checkin/{id}`.

**Q11. Build number in the footers and app details (100 FR-001, 103 FR-004).** The build number needs `expo-application`, a native package (a new App Store build). EAS raises the build number remotely, so it isn't in the app config.
- **Recommend:** show "Our Cocon {version}" now (the build number is left out) and add a P2 to `032-later`: add `expo-application` with the next App Store build.
- OS version and device model come from `expo-device` and `Platform`, already installed.

**Q12. Details I'll settle unless you object:**
- **Time zone sheet:**
  - When the member has no zone of their own and the phone is on the family's clock, the sheet shows one option, ticked.
  - On web, the first option names the browser's zone.
- **Read-only and offline:** the new pages use the existing `readOnly={!online}` and the read-only refusal toasts, like the pages they replace.
- **Menu details:**
  - Connected calendars counts with the existing outgoing calendars query.
  - Kitchen's detail is built from the family settings already loaded.
  - "{city} time" uses `useTimeZone`.
- **Split view (101):**
  - Each `/settings/*` route renders `SettingsShell`, which below 960 is today's `PushedScreen` and at 960+ is `SplitView` + `RouteRail` (Menu active) + the Menu pane + the page panel.
  - `/menu` at 960+ does `router.replace` to the last page, stored with the app's existing device storage (`ChoiceStorage`).
  - Rows `router.replace` between settings pages, so Back never walks through them.
- **Retired screens:** `OC-CalSettings`, `OC-SettingsRecipes`, `OC-SettingsGroceries` and `OC-Menu` are marked retired in `design/README.md`; the files stay.

## PRs

- [x] **PR 1: 100 Menu and settings grouped by who they affect.** Branch `claude/inspiring-pascal-pe07hv` from `main` (Q5). Done: https://github.com/gabdeum/our-cocon/pull/182 (CI green 2026-12-13). Decisions while building: Help & feedback opens ourcocon.com/support until 103; footer version without build number (032-later L229); with no family time zone yet, the owner's "This phone's time zone" sets the family's; new `layout-settings` token (600) and `ListRow.danger`; no divider under Kitchen's store example; the Founders' circle stays on Family until 102.
  - **Adds:**
    - **Migration:** `member_calendar_settings.quiet_enabled boolean not null default true` (add-table: types, schema, tests); `family_quiet_hours()` returns null hours when off; `pnpm db:types`.
    - **Notifier:** `todo.ts`, `checkin-pushes.ts` and `@cocon/reminders` treat no quiet hours as "send at the time" (Q2); scheduler unit test (SC-004).
    - **UI package:** the `ScopeTag` component (add-component; heading reads "Notifications, just for you"), and `AppGrid` `columns`.
    - **Menu:** `MenuScreen` regrouped (profile card, Apps 3 across, Just for you, Whole family, Our Cocon, Admin, footer); Help & feedback points to the support page until 103.
    - **New pages:** `/settings/account`, `/settings/display` (with the time zone sheet), `/settings/times`, `/settings/kitchen`.
    - **Changed pages:**
      - `/settings/family`: family name first; the account section and my colour leave.
      - `/settings/notifications`: the "Pause at night" switch; the hours row hides when it's off.
      - The scope tag on AI assistants and Connected calendars.
      - Medium layout, max 600, on all of them.
    - **Claude:** `ConnectSheet` gets Claude's 3 steps, "Open Claude's directory" and a per-assistant `checkStep`. `apps/site/src/pages/support.html` gets the same steps.
    - **Removed:** `/settings/calendar`, `/settings/recipes`, `/settings/groceries`, their components, `Stack.Screen` entries, `SETTINGS_PAGES` paths, strings (en, fr, es) and tests.
    - **Docs:** `design/flows.md`, `design/README.md` (retired sources).
    - **Events:** `menu_row_opened` (replaces `settings_row_opened`, Q3), `time_zone_set`, `notification_settings_changed` + `quiet_enabled` (Q4).
  - **Tests:**
    - SC-001: one table test listing every old control and its new route.
    - SC-002: non-owner read-only on Family name, Times and Delete family.
    - SC-003: units, time format and time zone are per member (RPC + screen).
    - SC-004: scheduler, on and off; pgTAP for the column and `family_quiet_hours`.
    - SC-005: the Connect sheet opens the directory URL; check at step 2.
    - SC-006: grep-style test that no file imports the removed screens.
  - **Depends on:** 025, 027, 029, 033, 036, 046, 050, 051, 059, 063, 071, 076, 080, 099.
- [x] **PR 2: 101 Menu split view on larger screens.** Branch `101-menu-split-view` from `main` (PR 1 merged). Done: https://github.com/gabdeum/our-cocon/pull/183 (CI green 2026-12-14). Decisions while building: new `surface-panel` colour token kept out of the Live Activity's Swift theme (`native: false`, no iOS build); panel radius `radius-2xl` (28, drawing 30); 2 columns from 880 through an opt-in `SettingsFlow` on Your account, Notifications, Language & display, Family and Kitchen, split evenly by group; Recently deleted and the admin pages keep a small bar title without back link in the panel (032-later L230); the pane is drawn per route, so its scroll resets per page (L231); Privacy · Terms · version footer kept at the end of the pane; tapping the open page's row does nothing and isn't tracked.
  - **Adds:**
    - `SettingsShell` (Q12) and a `MenuPane`: rows without details; counts on AI, Family and Deleted; tiles To-dos and Timers; selected row with `aria-current="page"`.
    - The last page opened, stored on the device; `/menu` at 960+ opens it (falls back to Your account, including when admin rights are gone).
    - Sub-pages (Language, a connected calendar, Recently deleted's sheet) inside the panel with a back link to their page.
    - Panels 880+ wide flow into 2 columns.
    - Live resize and rotation.
    - `menu_row_opened.layout`.
  - **Tests:** SC-001 at 1180 × 820 and 1366 × 1024 for every page; SC-002 rotation to 820 keeps the page with "Back to Menu"; SC-003 reload of `/settings/kitchen`.
  - **Depends on:** PR 1, 063, 064, 065.
- [x] **PR 3: 102 Plan page with the subscription on it.** → https://github.com/gabdeum/our-cocon/pull/184 (from `main`). Decisions: Manage keeps `deepLinkToSubscriptions` (it is StoreKit's `showManageSubscriptions` sheet on iOS, Q8); `/plan` sheet + `/settings/plan` page share `PlanPage`; new `PlanStatusCard` / `PriceCard` and `layout-plan` (no native build); `paywall_viewed` once when the price card shows; sheet closes before its toast; Founders' circle tile uses `sparkle`. Branch `102-plan-page` from `main` (or PR 2's branch).
  - **Adds:**
    - `PlanPage`: status card per 095 state, price card with Subscribe that starts the purchase on the page, subscriptions list, Manage subscription for the subscriber (Q8), Restore, legal, Founders' circle moved from Family, web card.
    - Routes: `/settings/plan` (pushed), `/plan` (sheet, Q7), and `/plan/subscribe` redirecting to `/settings/plan`.
    - Wiring: `openPaywall` → `/plan`; `PlanBanner` → `/settings/plan`.
    - `Paywall.tsx` removed, with its test cases moved to the Plan page.
    - Events: `surface` on 095's events, `plan_manage_opened`.
    - 760 cap and side-by-side cards in the split panel.
  - **Tests:**
    - SC-001: Subscribe → subscribed state, with a store fake.
    - SC-002: a blocked write opens the sheet; subscribing closes it.
    - SC-003: Manage subscription only for the subscriber.
    - SC-004: one screen test per 095 state.
  - **Depends on:** PRs 1–2, 080, 095.
- [x] **PR 4: 103 Help & feedback.** Branch `103-help-and-feedback` from `main`. Opened as https://github.com/gabdeum/our-cocon/pull/185.
  - **Decisions while building:** no build number in the footer or app details (L229); icons from the set (no star or external-link: `sparkle`, `gift`, `link`); app messages have their own limit key (`app:` + address) and CORS allows supabase-js's headers (security review); "Next check-in today/tomorrow" for 0–1 days, "Your family is a founder" while paused. Also, at Gabriel's request: settings pages and the Menu use the full width (tokens `layout-settings` and `layout-plan` removed).
  - **Adds:**
    - `/settings/help` and `/settings/help/write` (full-screen modal, centred card from 600).
    - `ContactAppMessage` in `packages/schemas/contact.ts`, copied to `_shared`.
    - The `contact` function's signed-in path (Q9): JWT check, account email as reply-to, topic mapping, the "From the app · {family id} · {member id}" line and the app details.
    - `my_checkin_status()` (Q10).
    - App details and "Copy app details" (Q11).
    - Rate Our Cocon.
    - `EXPO_PUBLIC_APP_STORE_URL` documented in `env.example`.
    - Events: `help_opened`, `help_message_sent`, `help_link_opened`.
    - The Menu row points to the new page.
  - **Tests:**
    - SC-002 function tests (no or bad JWT, too long, 6th in an hour, site path unchanged); SC-001 Mailpit check in "How to test on dev".
    - SC-003 the review URL.
    - SC-004 non-founders never see the row; pgTAP for `my_checkin_status`.
    - Screen states: empty → Send disabled, sent toast, failed toast keeps the text, rate-limited message.
  - **For Gabriel:** add `EXPO_PUBLIC_APP_STORE_URL` to EAS `production` (I'll say when).
  - **Depends on:** PRs 1–3, 080–083, 090.
