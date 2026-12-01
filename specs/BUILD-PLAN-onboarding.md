# Build plan: onboarding (specs 084–089)

The single source of truth for building the onboarding hand-off. Read this first after a `/compact`, then carry on with the first unticked spec.

Approved by Gabriel on 2026-11-30, with every recommendation below accepted (Q1–Q10) and the 3-PR grouping. Still open: the Plan step's copy and [PRICE] (Q7). Ask before building 088.

## Context
The onboarding hand-off (cocon-onboarding-handoff-20261130) replaces today's first run. Today that is Sign in → `/welcome/family` (FamilySetup: your name and a free-text family name) → Home, and invites go through `/join/[token]` (Join.tsx).

The new flow is a guided, resumable flow with two paths:
- **Create:** About you, Name, Settings, Assistant, Plan, Invite.
- **Join:** Code, About you, Settings, Assistant, You're in.

It adds 24-hour invites with a 6-digit code and settings pre-filled from the device, and gives iPad and laptop their own layouts.

Placeholders: O1 → 084, O2 → 085, O3 → 086, O4 → 087, O5 → 088, O6 → 089. Hand-off PR: #150 "Onboarding: specs and design", branch `handoff/cocon-onboarding-handoff-20261130`.

## Rules for every PR
- **3 PRs, in order (see PRs).** Each PR branches from the previous PR's branch (the first from the hand-off branch) and says so in its description. Nothing is merged.
- **Build:** `/build-spec NNN`, `pnpm test <path>` while iterating, and CI green on the PR (no local `pnpm check`). Then the `reviewer` subagent, plus `security-reviewer` on 084, 086, 087 and 088 (RLS, invites, user data).
- **Paperwork:**
  - Changelog line in the spec, `032-later` updates, and new events listed in the PR.
  - Strings go in en, fr and es through the `translate` skill.
  - The PR and the final message end with "How to test on dev".
- **After the PR:** tick it here with the link and the decisions made, then `/compact` (or stop and tell Gabriel the next PR).
- **Releases:** no new native packages are planned. The QR library (`react-native-qrcode-svg`) is JS on top of `react-native-svg`, and detection uses `Intl`, not `expo-localization`. So every PR ships as an update, with the backend released first.

## Name check against the code (step 6)
| Name in the specs | In the repo today | Plan |
| --- | --- | --- |
| `lib/locale/detectDefaults` | Missing. Pieces exist: `deviceLocale()` (`lib/language.tsx`), `device24h()` (`lib/calendar-prefs.tsx`), `deviceRegion()` (`lib/calendar-header.ts`), `weekStartFor()` (`packages/calendar/dates.ts`), `deviceTimeZone()` (`lib/clock.ts`) | New `apps/app/lib/device-defaults.ts` (lib files are flat, kebab-case) built from those helpers |
| `lookup_invite` | Missing. `invite_status(token)` and `accept_invite(token, name, replace_own_family)` exist | New `lookup_invite(code)`; `invite_status` stays for links |
| `onboarding_step`, `onboarding_completed_at` | Missing | New columns on `members` |
| `time_format`, `week_start` | **Exist per person** in `member_calendar_settings` (`'automatic'\|'24h'\|'12h'`, `'automatic'\|'sunday'\|'monday'`) | Reuse them (Q5) |
| `language` | **Exists**: `members.language` (`automatic\|en\|fr\|es`, `set_my_language`) | Reuse it (Q5) |
| `time_zone` | **No per-person column.** There is `family_calendar_settings.home_time_zone` (claimed from the first device) and `member_calendar_settings.away_time_zone` (071) | No new column (Q5) |
| `units`, `store_profile` | Exist in `family_settings` (store default `us`); a person's units override is in `member_recipe_settings.units` | Reuse them. `create_family` makes no `family_settings` row; onboarding upserts it |
| `plan_track`, `trial_ends_at` | Missing. **080 covers the feedback track:** `families.founders_joined_at`, `join_founders_circle()`, `founders_places_left()`, cap 100 | Q7 |
| `invites.code` / `token` / `expires_at` | `invites` exists with `token_hash` (raw token never stored), `expires_at` 7 days, **single use** (`used_by`/`used_at`), `member_id` (managed members), many open per family, no revoke | Q4 |
| `onboarding_*` events | None | New |
| `invite_*` events | `invite_sent`, `invite_accepted`, `invite_expired_seen` exist | Q8 |
| `layout_tier` | **Already a super property on every event** (spec 063, `lib/layout-analytics.ts`) | 089 needs no tracking work |
| Routes | `/welcome/family` (FamilySetup) and `/join/[token]` (Join) exist; the gate's `noFamily` state sends people to `/welcome/family` | Q1 |
| "joined" notification (003) | Doesn't exist (`notification_log.kind` has none) | Nothing is sent ("if any") |
| UI | Exist: `SegmentedControl`, `RadioCard`, `ColorSwatch` (free/taken/selected), `Avatar`/`AvatarStack`, `Toast`, `Callout`, `CookProgress` segments, `useLayoutTier`. Missing: 6-digit code input, QR, onboarding step panel | `add-component` for CodeInput, InviteQr and OnboardingStepPanel |

## Decisions (accepted with the plan, 2026-11-30)
- **Q1 Old screens.** The new flow replaces `/welcome/family` and its FamilySetup (deleted, and the route redirects to `/onboarding`). `/join/[token]` keeps its public preview and its sign-in, then hands over to `/onboarding/join?token=…`, which replaces Join.tsx's name step. The gate's `noFamily` state goes to `/onboarding`, and a member whose `onboarding_completed_at` is null goes to their saved step.
- **Q2 Existing people.** The migration sets `onboarding_completed_at = now()` for every existing member, managed members included, so nobody already in a family sees onboarding.
- **Q3 Limits.** Names: the UI limits them to 30, as the spec says. The DB keeps its limits: 40 for a display name, 60 for a family name. The family name is saved literally as "The {name} Cocon" (empty name: "Our Cocon"). The 8 colours repeat once all are taken, as `_next_color` already does. The "Someone just picked that colour" check runs inside `accept_invite` and `create_family`, which both gain a `color` parameter.
- **Q4 Invites (biggest change).**
  - **One family invite:** each family gets one active, shared invite that anyone can use any number of times. It has a 6-digit code (unique among active invites) and a 43-character token, and expires after 24 hours.
  - **Storing the token:** it is stored so the Invite screen and Settings › Family can show the same link again. Members of that family read it only through `current_invite()`, and the 6-digit code gives the same access anyway.
  - **Invites for managed members** (spec 033, "Invite James") stay one per person and single use, also 24 hours, also with a code.
  - **Old invites:** existing 7-day invites keep working until they expire.
  - **Revoke:** Settings › Family gets "Stop this invite" (a new function, `revoke_invite`).
  - **Settings › Family "Invite"** opens the Invite content as a sheet (centred card from 600 px). It isn't drawn, so I'll describe it in OC-Onboarding.md.
  - **Who can invite:** any member, as today. The spec says "owner".
  - **Lookup:** limited to 5 failed lookups per account per 10 minutes (new table `invite_lookup_failures`).
- **Q5 Settings from the device (085).**
  - **Week start** stays per person: calendar decision C8 says it follows the device region and each member can override it. It moves to "Just for you" on both paths and is saved to `member_calendar_settings.week_start`. The family card then has Units and Where you shop.
  - **Time format** is saved as an explicit `24h` or `12h`, per FR-008.
  - **Language** stays `automatic` unless the person changes it, so the app keeps following the phone and the translations already in place. French and Spanish exist now, so the spec's "English only" note is out of date.
  - **No personal time zone:** create keeps the existing `claim_home_time_zone`, and travelling is spec 071's job.
  - **Detection uses `Intl`, not `expo-localization`,** so no new build is needed.
- **Q6 Assistant step (087).**
  - **Pre-select:** nothing is pre-selected on create (the spec author's recommendation). The join path pre-selects what the family uses.
  - **Family callout:** there is no table of connections, only the person's own OAuth consents. A new security-definer function `family_assistants()` returns each member's first name and assistant for the caller's family. Your family will see which assistant each of you uses; that is the spec's intent.
  - **Returning from the connect flow:** the connect flow (spec 025) doesn't come back on its own. The step reuses ConnectSheet and checks again when the app returns to the foreground; once the assistant is connected it moves on.
  - **Logos:** whatever the AI assistants screen uses today.
- **Q7 Plan step vs the Founders' circle (088).**
  - **Same thing:** the founding families are the Founders' circle. The "Join the founding families" button calls `join_founders_circle`, which gets a way to skip its 7-day wait when called from onboarding. "On the feedback track" means `founders_joined_at` is set, so there is **no `plan_track` column**.
  - **"1 month free"** counts as one "Not now" on the Founders' invite sheet.
  - **Deferred to the entitlements spec (032-later L175):** `trial_ends_at`, the day-25 reminder (email and in-app), and [PRICE].
  - **Copy:** 080 gives founders +1 month per completed check-in, not a fixed "[N] months free". So the founders choice reads "Extra free months" with "+1 month for each check-in you answer". I need your copy and your [PRICE].
  - **Naming:** the screen says "founding families" and the app says "Founders' circle". I'd use "Founders' circle" everywhere.
- **Q8 Events.** Keep `family_created` and `invite_accepted`, which existing funnels use. Add every `onboarding_*` event from the specs, plus `invite_created`, `invite_shared` (`method`, `source`) and `invite_lookup`. Retire `invite_sent` (replaced by `invite_shared`) and `invite_expired_seen` (replaced by `invite_lookup` with `result: expired`). The spec's `onboarding_completed.plan_track` becomes `founders` (bool).
- **Q9 Already in a family.** Keep spec 003's behaviour: a person who is the only member of their own family can swap to the invited one (the confirm dialog). Otherwise they see the spec's "You're already in the {family} Cocon" with "Open my Cocon".
- **Q10 Medium-size screens.** Only Join is drawn at 600–959 px. The other steps follow 089 FR-003 without their own drawings.
- **Q11 Family name on the join screens (Gabriel, 2026-11-30).** Use the saved full name ("Join The Martin Cocon"). Join About you's title is "What should your family call you?", as on create, because the surname isn't stored on its own.

## PRs (in build order)
**Grouping (Gabriel, 2026-11-30): 3 PRs**, with one commit per spec inside each PR, `/build-spec NNN` for each spec in turn, and a `/compact` between specs.
- **PR A `084-085-onboarding-flow`** (084 + 085), from the hand-off branch: the first run works from start to finish.
- **PR B `086-088-onboarding-steps`** (086 + 087 + 088), from PR A's branch.
- **PR C `089-onboarding-larger-screens`** (089), from PR B's branch.

The specs inside each PR:
- [x] **084 Onboarding flow** (PR A: https://github.com/gabdeum/our-cocon/pull/151, branch `084-085-onboarding-flow`, base the hand-off branch #150). Decisions: Q11; joiners have no Back on About you; Welcome's pill has no globe icon (none in the set); `invite_status` returns members' first names and colours. Security review: no High/Medium.
  - **For 086 (security review):** the code lookup must need sign-in and be rate-limited per account (and IP); return the members list only once a code matches.
  - **Migration:** `members.onboarding_step`, `onboarding_completed_at` (backfilled, Q2). `create_family(name, display_name, color)` also upserts `family_settings`. `accept_invite` gains `color`, with the colour-taken check. A new `set_onboarding_step`.
  - **App:** `apps/app/app/onboarding/*` (welcome, about-you, name-cocon, join, join-done; settings, assistant, plan and invite as pass-through screens). The gate in `lib/session.tsx` and `session.test.ts`. `/welcome/family` and Join.tsx replaced (Q1).
  - **Components:** the onboarding frame and progress bar (from `CookProgress`) and the colour grid (from `ColorSwatch`).
  - **Join path in this PR:** works with link tokens only; the code boxes come in 086. The language pill opens the 076 Language picker.
  - **Rest:** strings, events, SQL tests, screen tests.
- [x] **085 Settings from the device** (PR A: https://github.com/gabdeum/our-cocon/pull/151). Decisions: units and week start under "Just for you" (decision 25, Q5); the family card has only Where you shop; language isn't in the RPC (the Language page saves it); `not_owner` in the RPC guards the flow, not access (any member can change the store from Groceries). Also did L187 (Family name in Settings › Family). Security review: no High/Medium.
  - `lib/device-defaults.ts` and its tests (en-US, en-GB, fr-FR, de-DE, en-AU, detection throws).
  - The Settings and JoinSettings steps, saved in one call through a new RPC `save_onboarding_settings` (member's calendar settings, language, the family's units and store profile).
  - Events.
- [x] **086 Invites with a code, valid 24 hours** (PR B: https://github.com/gabdeum/our-cocon/pull/152, branch `086-088-onboarding-steps`, base `084-085-onboarding-flow`, draft until 088). Decisions: `create_invite` kept and now returns the family invite (many tests use it); wrong codes counted per email hash (survives account deletion) plus a global brake of 100 a minute; stopped codes read "not found", expired ones for 7 days only, first names only; the QR is drawn from `qrcode` + `react-native-svg` (`react-native-qrcode-svg` ships JSX the tests can't load); `invite_shared` has `source` (Q8); per-IP limit is 032-later L2. Security review: no High; Mediums fixed.
  - **Migration (Q4):** `code`, stored token, multi-use family invite, `revoke_invite`, `current_invite`, `lookup_invite(code)`, the failure table and its rate limit. SQL tests with a fake clock and the rate limit.
  - **Components:** `CodeInput` (6 boxes, paste fills them all, a pasted link works) and `InviteQr` (`react-native-qrcode-svg`).
  - **Screens:** the Invite step, the JoinCode lookup and its error states, the Settings › Family invite sheet and revoke, and `lib/invite.ts` updated.
  - Events (Q8).
- [x] **087 Assistant step** (PR B: https://github.com/gabdeum/our-cocon/pull/152). Decisions: `family_assistants()` returns member ids and assistants only (latest use first, no times), never the caller's own nor through an assistant's token; the join pre-selection is the assistant most members use; `onboarding_assistant_selected` is sent on Connect; `RadioCard` gained `sub` and `tile`; ConnectSheet moved to its own file with `onConnected` and `checkOnReturn`. Security review: no High/Medium (Low: dropped `last_used_at` from the result). SC-002 with real assistants is 032-later L190.
  - `family_assistants()` with its RLS test.
  - Assistant and JoinAssistant, reusing ConnectSheet, with the foreground recheck.
  - Events.
- [x] **088 Plan step** (PR B: https://github.com/gabdeum/our-cocon/pull/152). Decisions: $3 a month and "Up to 6 months free" (Gabriel, 2026-12-01); `choose_plan` joins on day 0 through a helper shared with `join_founders_circle`; one place per person (`founders_places.taken_by`, security review), and only the family's creator; new `Timeline` component; `RadioCard` gained `size="lg"` and `tag`. Security review: High (one account looping delete/create) fixed; Medium (many accounts) is 032-later L191.
  - `join_founders_circle` from onboarding (no 7-day wait), the "1 month free" choice counting as one dismissal, and the race-lost message on the next screen.
  - The Plan screen with placeholders from config.
  - Events. The entitlements items go into 032-later.
- [x] **089 Larger screens** (PR C: https://github.com/gabdeum/our-cocon/pull/153, branch `089-onboarding-larger-screens`, base `main` since #152 was merged). Decisions: the step panel lives inside `OnboardingFrame` (no design-system component, FR-006); paddings and widths are `layout-onboarding-*` tokens; one 760 column on every step, Back in the button row, Skip beside the overline (Gabriel, 2026-12-01); join panel "Join a Cocon" on the code step; medium keeps the phone top bar; `Timeline row`, `InviteCard wide`, `WelcomeHero tall` at 104. No security review (layout only). Past 1200 on the web is 032-later L192.
  - `OnboardingStepPanel` and a layout prop on the frame from `useLayoutTier`.
  - Two-column groups, the medium centred column, and a test that values survive a resize.
  - No tracking work.

Why 3 PRs and not 1: one PR would hold about 5 migrations, about 25 screens in 3 languages and several security reviews. It would be hard to review, and a CI failure would block everything. Within a PR, each spec still gets its own commit, Changelog line, reviewer pass and a tick here.

## Verification (each PR, per "How to test on dev")
- `pnpm dev`, then sign in as a new email through Mailpit (http://127.0.0.1:54324): Welcome, the create path, Home. Reload mid-way and check it resumes.
- A second browser profile joins with the code, and then with the link.
- SQL tests: `pnpm test supabase/tests/<file>`. CI runs the full suite on push.
- 089: check at 390, 768, 1024 and 1366 px wide in the browser.
