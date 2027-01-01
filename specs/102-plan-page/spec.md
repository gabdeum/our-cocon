# 102 — Plan page with the subscription on it

**Status**: Built · **Depends on**: 095 (free period and subscription), 080 (Founders' circle), 100 (Menu, scope tag)

The Plan page and the paywall become one page: status, price, Subscribe (Apple's purchase sheet), Manage subscription (Apple's manage sheet) and Restore purchases. Front-end only: StoreKit calls, entitlement checks and states are 095's, unchanged. Binding: `design/ui/OC-MenuSettings.md` › Plan; sources `OC-Plan.dc.html`, `OC-PlanSubscribed.dc.html`, `OC-PlanEnded.dc.html`.

## Functional requirements

- **FR-001** `/settings/plan` shows the status card for the family's state (free time with days left, free period ended, subscribed, complimentary, grace, both subscribed, web) with 095's copy, and the scope tag "Whole family".
- **FR-002** When the family isn't subscribed (and not complimentary), the page shows the price card: price from StoreKit (`PLAN_PRICE_USD` as fallback while loading, as the paywall does today), the three benefits, **Subscribe**, the early-subscribe note in free time, Restore purchases.
- **FR-003** **Subscribe** starts the StoreKit purchase directly: Apple's own sheet slides up over the page. All 095 outcomes (subscribed, restored, failed, unverified, other account, no purchase, waiting) show on this page with their existing copy.
- **FR-004** Subscribed: the subscriptions list and **Manage subscription** for the subscriber only, which opens Apple's manage-subscriptions sheet in the app (StoreKit `showManageSubscriptions`); on web, hidden. Restore purchases stays for everyone.
- **FR-005** The paywall merges in: a write refused because the family is read-only opens `/settings/plan` as a sheet (065 presentation from 600) instead of `Paywall`. `/plan/subscribe` redirects to `/settings/plan`. Remove `Paywall.tsx` once nothing imports it (keep its tests' cases on the Plan page). `PlanBanner` links to `/settings/plan`. The notifier's trial email link (`/settings/plan`) is unchanged.
- **FR-006** Founders' circle (founders only) moves here from Family: title, sub, "Leave the circle" and its dialog, unchanged logic.
- **FR-007** Legal text and Terms / Privacy links always show under the price or the subscriptions.
- **FR-008** Web: the price card's Subscribe is replaced by 095's web card ("Subscribe from the iPhone app" + "Get the iPhone app" → `appStoreUrl`).

## Success criteria

- **SC-001** In free time, tapping Subscribe opens Apple's sheet; after paying, the page shows Subscribed without leaving it.
- **SC-002** A read-only family's blocked write opens the Plan sheet; subscribing there closes it and the write can be retried.
- **SC-003** Only the subscriber sees Manage subscription; it opens Apple's sheet on iPhone.
- **SC-004** Every 095 state renders its copy on this page (screen test per state).

## Tracking (PostHog)

| Event | When | Properties |
| --- | --- | --- |
| 095's existing paywall and purchase events | as today | add `surface` (plan_page, plan_sheet) |
| `plan_manage_opened` (new) | Manage subscription tapped | — |

## Warnings and errors

- StoreKit price not loaded: `paywall.priceLoading` in place of the price; Subscribe disabled until it loads.
- All purchase errors: 095's existing messages, shown on the page.

## Decisions

- One Plan page; a blocked write opens it as a sheet; `/plan/subscribe` redirects. *(default accepted)*
- Founders' circle lives on Plan. *(default accepted)*
- Price shown is StoreKit's; $3 in the mockups is today's App Store price. *(default accepted)*

## Changelog

- 2026-12-13: First version, from the cocon-menu-settings handoff.
- 2026-12-14: Built. One `PlanPage` for `/settings/plan` (pushed; beside the Menu pane from 960, 760 wide with the price card to the right) and `/plan` (the sheet a refused write opens: a card from 600, full screen on a phone); `/plan/subscribe` redirects to `/settings/plan`, keeping `?source=`. `Paywall.tsx` and `PlanSettings.tsx` removed, their cases in `PlanPage.test.tsx`. New `packages/ui` `PlanStatusCard` and `PriceCard` (PlanCards README) and token `layout-plan` (760). Events: `surface` on `paywall_viewed` (optional: the MCP server's `assistant` has none) and `restore_purchases_tapped`; new `plan_manage_opened`. Decisions and deviations:
  - Manage subscription keeps expo-iap's `deepLinkToSubscriptions`: on iOS it calls StoreKit's `AppStore.showManageSubscriptions(in:)`, Apple's sheet in the app (build plan Q8).
  - On the page, every purchase outcome is a toast and the page stays; in the sheet, every outcome but a cancel closes it first, then the toast (spec 095: a toast under a full-screen layer stays hidden).
  - `paywall_viewed` fires once, when the price card shows (free time or ended, and the family can buy).
  - Price: StoreKit's on the iPhone, "Loading the price…" while it loads (Subscribe disabled); `PLAN_PRICE_USD` on the web or if the App Store doesn't answer. Subscription rows read "{price} a month · renews {date}" with that price.
  - The days-left bar is the share of a 30-day free month left (a founder's longer free time shows full until its last month).
  - Grace and "both subscribed" are the status card's body (warn and sage); the card's title is "Subscribed".
  - The note under Manage subscription shows only to the subscriber, with it. Restore purchases is hidden on the web (no StoreKit there).
  - Founders' circle: `sparkle` icon on a soft tile (no star icon exists); "Leave the circle" is a danger row in the card, disabled offline as on Family. Its strings moved from `settings.family` to `plan`; `paywall.title` removed.
- 2026-12-14 (with 103, Gabriel's call): the 760 cap beside the Menu pane is gone (token `layout-plan` removed): the page uses the panel's full width, the price card still on the right.
- 2026-12-31: A family that isn't in the Founders' circle can join it from the page while places are left (080 FR-010); not on the sheet a refused write opens.
