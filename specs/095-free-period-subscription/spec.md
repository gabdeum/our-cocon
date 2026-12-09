# Feature Specification: 095 — Free period and family subscription

**Status**: Built · **Depends on**: 004 (`_stamp_row` on every family table), 046 (notices), 080–083 (Founders' circle, check-ins, the notifier's emails, 083's app admins and Admin section), 088 (Plan step, `packages/schemas/plan.ts`), 090 (Terms and Privacy URLs, which Apple requires on the paywall), 092 (App Store release setup), 093 (review families stay free)
**Input**: After its free time, a family keeps going for $3 a month, bought in the iPhone app, as the Plan step already promises. Ships before the app is submitted to the App Store (Gabriel, 2026-12-03). Does 032-later L175.
**Design**: none drawn. The Plan page, paywall and banners are described here, built from existing components (PushedScreen, ListRow, Button, StatusBanner, Callout).

## User Scenarios & Testing

### User Story 1 — The free month ends (P1)
**Given** "The Demanges" was made 25 days ago and nobody subscribes, **Then** Gabriel (the owner) gets an email and Home shows "Your free month ends on {date}. Subscribe to keep adding things." **When** day 30 passes, **Then** everyone in the family still sees everything, but adding or changing anything opens the paywall on iPhone ("Subscribe from the iPhone app" on the web). Their assistants answer "Your Cocon's free period has ended. Subscribe in the Our Cocon iPhone app to keep adding things."

### User Story 2 — One person subscribes for the family (P1)
**Given** the family is read-only, **When** Alex taps "Subscribe" on the paywall and confirms with Face ID, **Then** within 10 seconds the whole family can add and change things again, on every device and through assistants, and Settings › Plan reads "Subscribed by Alex · renews {date}".

### User Story 3 — Restore on a new phone (P1)
**Given** Alex reinstalls the app, **When** they tap "Restore purchases", **Then** the subscription is found and the family stays subscribed; if nothing is found: "No subscription found for this Apple Account."

### User Story 4 — Founders earn their months (P1)
**Given** a Founders' circle family has answered 3 check-ins, **Then** its free time runs 4 months from its start (1 + 3), and 082's done screen says "Your free time now runs until {date}." It never goes past 6 months, and months earned stay after leaving the circle.

### User Story 5 — Gabriel gives his parents a free plan (P1)
**Given** Gabriel is an app admin and his parents made their own Cocon, **When** he opens Settings › Admin › Free plans, taps "Add a family", types his mother's email, checks "Les Demange" and its members, and taps "Give a free plan" with "For good", **Then** their Cocon never goes read-only, they get no reminder, and their Settings › Plan reads "Free, courtesy of Our Cocon".

### User Story 6 — The subscription stops (P1)
**Given** Alex cancels in their Apple Account or gets a refund, **When** Apple's notification arrives, **Then** the family goes read-only within a minute of the paid period ending (at once for a refund).

### Edge cases
- Subscribing early, during the free time: allowed from Settings › Plan. The free time isn't lost: Apple charges from the day of purchase (accepted; the Plan page says "Your free time ends on {date}. Subscribing now starts the plan today.").
- Two members both subscribe: the family stays subscribed; Settings › Plan shows both and says "You're both subscribed. One of you can cancel in Settings › Apple Account › Subscriptions."
- The subscriber leaves the family or deletes their account: the family keeps access until the paid period ends, then goes read-only. A renewal follows the subscriber: it applies to the family they're in at that time.
- Billing problem at renewal: the family keeps access while Apple retries during its billing grace period (turned on in App Store Connect), and Settings › Plan says "Apple couldn't renew the subscription. Check your payment details in Settings › Apple Account."
- Review families (093) and families Gabriel marks as complimentary never go read-only, but can still open the paywall and buy (App Review tests the purchase).
- App Review buys in Apple's sandbox against prod: prod stores sandbox purchases with their environment; they unlock a family only when it's a review family or an app admin made them (TestFlight testers can make them too).
- Offline: the plan state shown is the last one loaded; writes are already blocked offline (decision 11).
- Read-only never blocks: deleting the account or the family, leaving, signing out, your own settings (name, language, notifications, units), timers and cooking mode, check-in answers, and undoing nothing (Undo is a write: blocked).

## Requirements

### Free time and access
- **FR-001 Free time**: `families.free_from` (timestamptz, default now(); existing families get the release day of this spec). Free until `free_from + 30 days` (`FREE_TRIAL_DAYS`). For a family that joined the Founders' circle: `free_from + (1 + completed check-ins) months`, at most `FOUNDERS_MAX_FREE_MONTHS` (6). Completed check-ins are those with `survey_instances.first_completed_at` set, counted even after leaving the circle. One SQL function `family_free_until(family)` computes it: no stored end date to keep in step.
- **FR-002 Free plans**: `families.complimentary_until` (nullable timestamptz; `infinity` = for good). Members can't change it (only the service role and the admin functions below). Set by the review seed (093, for good) and by app admins in Settings › Admin › Free plans (FR-019).
- **FR-003 Subscriptions**: new table `family_subscriptions` (use the `add-table` skill): family id, subscriber user id (null once deleted), `original_transaction_id` (unique), product id, environment (production / sandbox), status (active / grace / expired / refunded / revoked), `expires_at`, updated at. Only the server writes; members read their family's rows (status, expiry, the subscriber's member name).
- **FR-004 Access**: `family_access(family)` returns `free` / `subscribed` / `complimentary` / `read_only`, with the date it changes; `my_plan()` gives the app that, the free-until date, the subscriptions and whether the caller may buy (always, unless they already have an active subscription for this family). Shared rules in `packages/schemas/plan.ts`.
- **FR-005 Read-only in the database**: `_stamp_row` (on every family table already) refuses inserts and updates when the family is `read_only`, with SQLSTATE `42501` and hint `read_only`. Content deletes get the same check through a before-delete trigger added by the same loop. The exempt tables and functions are those in the Edge cases (personal settings, account and family deletion, check-ins); list them in the migration. Database tests for each module.
- **FR-006 Assistants**: `errorSentence` maps the `read_only` refusal to the sentence in User Story 1 (like `ai_not_allowed`), tracked with `paywall_viewed` (`source` = assistant). Reads keep working.

### Buying on iPhone
- **FR-007 Product**: subscription group "Our Cocon", one auto-renewable product `cocon_family_monthly` at $3 (`PLAN_PRICE_USD`; App Store prices other countries), billing grace period on. No Apple free trial (our free time is our own).
- **FR-008 StoreKit**: StoreKit 2 through whichever of `expo-iap` and `react-native-iap` is maintained at build time (needs a new build). The purchase carries `appAccountToken` = the subscriber's user id. Price shown from StoreKit, never hard-coded. Restore purchases reads the current entitlements and sends them to the server.
- **FR-009 Server**: one Edge Function `app-store`, opened in Caddy, using Apple's App Store Server Library (npm). `POST /verify` (a member's token; assistants refused): checks a signed transaction from the app with Apple (production first, then sandbox), then upserts `family_subscriptions` for the caller's family. `POST /notifications`: App Store Server Notifications v2, signature chain checked against Apple's root certificates. It handles SUBSCRIBED, DID_RENEW, DID_FAIL_TO_RENEW (grace), EXPIRED, GRACE_PERIOD_EXPIRED, REFUND, REVOKE and DID_CHANGE_RENEWAL_STATUS, finding the family through the subscriber (the `appAccountToken`). Keys (In-App Purchase key .p8, key id, issuer id) sealed like the Apple sign-in key (`infra/provision.sh`, docs/operations.md).
- **FR-010 Realtime**: when `family_subscriptions` changes, every member's app reloads `my_plan()` (the family's existing realtime channel), so others are unlocked within 10 seconds.

### Screens
- **FR-011 Settings › Plan** (new row in the Menu's settings, pushed page `/settings/plan`): the state and its date ("Free until 3 January", "Subscribed by Alex · renews 3 January", "Free period ended", "Free, courtesy of Our Cocon"), the subscriptions, "Subscribe" when the caller may buy (iPhone), "Restore purchases" (iPhone), "Manage subscription" (opens Apple's subscription page) for the subscriber. On the web: "Subscribe from the iPhone app" with the App Store link (`APP_STORE_URL` from config; hidden while empty).
- **FR-012 Paywall** (pushed screen `/plan/subscribe`, opened when a write is refused and from Settings › Plan): display-lg "Keep your Cocon going". Three benefit rows: "Everyone in your family, on every device", "Family plans, reminders, recipes and groceries", "Your AI assistants keep helping". A price card: StoreKit price + "per month for the whole family". Ink "Subscribe", link "Restore purchases". Caption: "Payment is charged to your Apple Account when you confirm. The subscription renews every month unless you cancel at least 24 hours before the end of the period. Manage or cancel it in your Apple Account settings." with links "Terms of Use" (`https://ourcocon.com/terms`) and "Privacy Policy" (`https://ourcocon.com/privacy`). On the web the paywall shows the benefits and "Subscribe from the iPhone app" instead of the price and buttons.
- **FR-013 Banners**: Home, from 5 days before the end: StatusBanner (honey) "Your free month ends on {date}. Subscribe to keep adding things." (founders: "Your free time ends on {date}…"), tap → paywall. When read-only: StatusBanner (warn-soft) "Your free period has ended. Subscribe to keep adding things." on Home, Calendar, Recipes and Groceries.
- **FR-014 Write refused in the app**: any mutation failing with hint `read_only` opens the paywall (iPhone) or a Dialog with the web paywall copy, instead of the usual error toast.
- **FR-015 Reminder email**: the notifier sends the owner one email 5 days before the free time ends (`TRIAL_REMINDER_DAYS_BEFORE`), through Resend like check-in emails, unless the family is subscribed or complimentary. Subject "Your Cocon's free month ends on {date}"; body says what happens (read-only, nothing deleted) and how to subscribe (the iPhone app). Logged so it's sent once.
- **FR-016 Founders' done screen** (082): adds the date line "Your free time now runs until {date}."
- **FR-017 Account deletion** (092): when the person has an active subscription, the dialog adds "Your App Store subscription doesn't stop by itself. Cancel it in Settings › Apple Account › Subscriptions." and a "Manage subscription" button.
- **FR-018 Privacy**: add "Purchases" to the privacy manifest (092 FR-004) and to the App Privacy answers (094); the privacy policy mentions subscriptions through Apple.
- **FR-019 Settings › Admin › Free plans** (beside 083's Family check-ins, visible only when `is_app_admin()`): app admins give a family a free plan.
  - The list of families on a free plan: family name, its members' names, "Free for good" or "Free until 3 March 2027", with "Remove" (confirm Dialog "Remove {family}'s free plan? They'll go back to their free time, or read-only if it has ended.").
  - "Add a family": type a member's email → the family's name and members show for a check → choose "For good" or "Until…" (date picker) → "Give a free plan". An email with no account or no Cocon: "No Cocon found for this email."
  - The admin's own family can be added the same way.
  - Database: `admin_find_family(email)`, `admin_set_free_plan(family, until)` and `admin_free_plans()`, security definer, refused unless `is_app_admin()` (never true for an assistant's token, as in 083). Each change is logged in a table only admins read (who, family, until, when), so a plan given by mistake can be traced.
  - The family sees it in Settings › Plan as "Free, courtesy of Our Cocon" (with the date when it has one), gets no reminder email or banners, and can still subscribe if they want to. When a dated free plan ends, the family goes back to its free time if any is left, otherwise read-only, with the usual banner.
- All copy in English, French and Spanish (`translate` skill; admin screens too, as 083's are).

## Success Criteria
- **SC-001**: A sandbox purchase on a TestFlight build unlocks every member within 10 seconds on iPhone, web and an assistant.
- **SC-002**: A refund or expiry notification (App Store Connect's test notification, then a sandbox expiry) makes the family read-only within a minute.
- **SC-003**: Restore purchases works on a fresh install.
- **SC-004**: Database tests: every content table refuses writes for a read-only family and accepts them when subscribed or complimentary; the exempt actions work while read-only; founders' months are counted and capped.
- **SC-005**: A forged notification (bad signature) changes nothing.
- **SC-006**: A non-admin account (and any assistant token) gets a refusal from every `admin_*` free-plan function, and the Free plans row is hidden (database and screen tests).

## Tracking (PostHog)
| Event | Properties | When |
| --- | --- | --- |
| `paywall_viewed` | `source` (trial_end / settings / blocked_write / banner / assistant) | Paywall shown, or an assistant refused |
| `subscription_started` | `days_into_free_time`, `environment` | Server verified a new purchase |
| `subscription_ended` | `reason` (expired / refunded / revoked) | Server notification |
| `restore_purchases_tapped` | `found` (bool) | Restore finished |
| `trial_reminder_sent` | `track` (standard / founders) | Reminder email sent |
| `admin_free_plan_set` | `for_good` (bool), `removed` (bool) | An admin gives, changes or removes a free plan |

## Warnings and errors
- Purchase failed: "The purchase didn't go through. You haven't been charged."
- Purchase cancelled in Apple's sheet: nothing shown.
- Verification failed after a purchase: "Your purchase went through, but we couldn't confirm it yet. In a minute, tap Restore purchases in Menu › Plan." (the notification usually fixes it on its own).
- Nothing to restore: "No subscription found for this Apple Account."
- Assistant, read-only: "Your Cocon's free period has ended. Subscribe in the Our Cocon iPhone app to keep adding things."

## Needs your attention
- **Before building** (App Store Connect): the Paid Applications agreement, banking and tax (can take days); the Small Business Program (15% instead of 30%); the subscription group and product, with its review screenshot (the paywall) and display name; billing grace period on; the App Store Server Notifications URL (prod and sandbox) `https://api.ourcocon.com/functions/v1/app-store/notifications`; an In-App Purchase key.
- **The first subscription is reviewed with an app version**: submit it together with the first App Store version.
- Needs a new iPhone build; the backend goes to prod first.
- Security review: the public `app-store` function, the read-only rule and the exemptions, and the admin free-plan functions. (Done 2026-12-04.)

## Changelog
- 2026-12-03: Ready. From the launch handoff (draft R9) and 032-later L175. Decided with Gabriel: ships before the App Store submission; purchase only in the iPhone app (web and Android point to it); read-only, not locked, after the free time; self-built checks, no RevenueCat. Defaults chosen here: the free time is computed, not stored; renewals follow the subscriber; sandbox purchases count on prod (App Review needs them).
- 2026-12-03: Free plans given by app admins from Settings › Admin › Free plans, for good or until a date (Gabriel: for his own family and his parents').
- 2026-12-04: Built. `family_free_until`, `family_access` and `my_plan()`; `families.free_from`, `complimentary_until` and `trial_reminder_sent_at`; `family_subscriptions` (live); the read-only refusal in `_stamp_row` plus a before-delete trigger on every stamped table (exempt: each person's settings, AI permissions and cooking sessions; deleting an account or the family; removing a member; the travel time zone); review families on a free plan for good (032-later L203); the `app-store` Edge Function (/verify, /notifications) opened in Caddy, its In-App Purchase key asked by `infra/provision.sh`; StoreKit 2 through `expo-iap` (needs a new build); Settings › Plan, the paywall, the banners (StatusBanner gains a `honey` tone and a whole-banner button), a refused write opening the paywall, the owner's reminder email (notifier), the founders' done-screen date line, the deletion dialog's subscription line, Purchases in the privacy manifest and the privacy policy, Admin › Free plans, and the assistant's sentence. Deviations: (1) on the web a refused write opens the paywall page (its web copy), not a Dialog: Dialogs are only for destructive choices; (2) "Manage subscription" in the deletion dialog is the Dialog's second choice, iPhone only; (3) Apple's npm library doesn't run in Supabase's Edge runtime (it needs Node's `X509Certificate`), so the function checks Apple's signatures with Web Crypto (`_shared/app-store-jws.ts`, root pinned to Apple Root CA G3; no OCSP check, 032-later); (4) family and membership management (names, invites, members without the app) stays open while read-only: those tables have no `_stamp_row`; (5) English dates read "January 3" (the calendar's words), with the year when it isn't this year's (always on Admin › Free plans); (6) `paywall_viewed`'s `banner` is the "ends on" banner and `trial_end` the read-only banner. Copy the spec didn't give (the Plan row's details, the Plan page's lines and buttons, the web block, the admin screen's labels, the reminder email's body) written here, in all three languages.
- 2026-12-04: Security review fixes: a shared grocery list can't write to a read-only family; recipe photos can't be uploaded, replaced or deleted while read-only (`my_family_writable()` in the Storage policies); removing a member without the app works while read-only; Apple's updates are applied in the order Apple signed them (`signed_at`), so a retried old notification can't undo a refund; /verify answers 503 instead of trusting the transaction's own dates when Apple's API can't be reached; a refund after the subscriber deleted their account is still saved. Sandbox purchases: see the next line.
- 2026-12-04: Decided with Gabriel after the security review: a sandbox purchase counts only for a review family or when an app admin made it (`_subscription_counts`), so a TestFlight tester can't subscribe a real family for free. Others are saved but unlock nothing; /verify answers `active: false` and the app shows its "couldn't confirm" message. Dev scripts to fake each state: `dev.sql`.
- 2026-12-04: From Gabriel's testing: a save refused in a sheet or dialog left the paywall hidden behind it; a refused write now closes every open sheet and dialog first (`dismissOverlays` in `@cocon/ui`, through their own `onClose`/`onCancel`).
- 2026-12-04: The price in one place: the iPhone's onboarding Plan step shows the App Store's price (as the paywall does); the website's home page takes `PLAN_PRICE_USD` when built, and a test checks the terms say the same; prices like 2.5 read "$2.50". How to change the price or run a sale: docs/operations.md › iPhone app › Changing the price.
- 2026-12-09: From Gabriel's TestFlight purchase: Apple's "subscribed" notification reached the server before the app's /verify, so the app's copy was the older one and came back as nothing, and the buyer read "couldn't confirm it" although the purchase was saved. An older write now returns the saved row (`app_store_record` › `stale`), and /verify answers from it. The paywall covers the screen while the purchase or the restore runs ("Setting up your subscription…" / "Looking for your subscription…", new `WaitingOverlay` in `@cocon/ui`).
- 2026-12-09: From Gabriel's TestFlight testing: Subscribe could wait forever when StoreKit closed its sheet without sending a purchase event. The purchase now also comes from `requestPurchase`'s own answer, an empty answer waits 5 s for a late event and then counts as failed, and the server check times out after 30 s ("couldn't confirm"). The waiting screen goes up only once Apple's sheet has closed with a purchase, never over it.
- 2026-12-09: An Apple Account holds one subscription, stamped with the Cocon account that bought it. When another Cocon account on the same Apple Account subscribes or restores, the server refuses it as not theirs (403 `not_yours`), and the app now says "This Apple Account already pays for another Cocon. Sign in to that Cocon, or subscribe with a different Apple Account." (was "No subscription found" / "couldn't confirm"). When Apple's sheet closes with no purchase and no error, the message says so and points to that likely cause.
- 2026-12-09: From Gabriel's TestFlight testing: with an Apple Account that already held the subscription (bought from another Cocon account), Subscribe went quiet after a second (StoreKit answered as if cancelled). Subscribe now first checks what the Apple Account holds, as Restore purchases does: one live for this person's family → "You're subscribed"; one bought from another Cocon account → "This Apple Account already pays for another Cocon…"; otherwise it buys as before.
- 2026-12-09: From Gabriel's TestFlight testing: on the iPhone the paywall is a full-screen layer, and its messages showed under it, hidden. Every outcome of Subscribe and Restore purchases (but a cancel) now closes the paywall first, then shows its message; the "couldn't confirm" message points to Menu › Plan for Restore purchases.
