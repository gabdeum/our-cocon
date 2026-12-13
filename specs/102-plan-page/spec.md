# 102 — Plan page with the subscription on it

**Status**: Ready to build · **Depends on**: 095 (free period and subscription), 080 (Founders' circle), 100 (Menu, scope tag)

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
