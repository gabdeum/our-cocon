# 108 — Gift list guest page: getting a gift and chipping in

**Status**: Built 2026-12-17 · **Depends on**: 106 (share links, `shared-list`, public shell), 107 (gifts, settings, ways to chip in)

What a guest sees on a shared gift list, and the sheet that opens when they tap a gift's button: mark it as theirs and buy it on the shop's site, or chip in part of the price through the family's payment apps. Cocon never handles money; guests confirm what they did. Layout and copy: `design/ui/OC-Lists.md` § Gift guest page (binding), sources `OC-GiftGuest`, `OC-GiftGive` and its wrappers (`OC-GiftGiveShop`, `-ShopBack`, `-ShopTell`, `-Chip`, `-Money`, `-MoneyTell`).

## Functional requirements

- **FR-001 Tables.** `gift_claims` (`gift_id`, `guest_key` (the guest's random browser id), `status` `held` | `ordered` | `released`, `held_until`, `guest_name`, `guest_contact`, `tracking`, `message`, stamps) and `gift_chip_ins` (`gift_id`, `guest_key`, `amount_cents`, `currency`, `way_app`, `guest_name`, `guest_contact`, `message`, stamps). Written only by the `shared-list` endpoint (service role); members read them through RLS-checked views that hide names, contacts and messages while Surprise mode hides them (FR-009).
- **FR-002 Guest page.** Per `OC-GiftGuest` on the 106 shell: title, the event date ("Saturday 10 January"), the gifts in the list's layout (Boxes or List), Most wanted first. Each gift's button follows the three cases (FR-003). Taken gifts: "Taken" (or "Taken by {first name}" when Surprise is off); the guest's own: "You’re getting it · Undo". Chip-in gifts show a progress bar "$45 of $180".
- **FR-003 Which case.** Per gift, from the list's chip-in setting and the gift's own (107 FR-006) and whether it has a shop link:
  1. chip-in off, link → "I’m getting this" → **Buy flow** (FR-004);
  2. chip-in on, link → "Buy or chip in" → sheet with `SegmentedControl` **Buy it | Chip in**, Buy it preselected; Buy it is offered only while nobody has chipped in;
  3. chip-in on, no link → "Chip in" → **Chip-in flow** (FR-005), with a progress bar; Full becomes "All that’s left";
  4. chip-in off, no link → "I’m getting this" just marks it (held → ordered at once), with Undo.
- **FR-004 Buy flow.** Tapping marks the gift `held` for this guest for **1 hour** ("It’s marked as yours now, so nobody doubles up"). The sheet shows the gift, its note in a box "Note from {family display name}" (first step only, when there is one), the delivery address with Copy (only if set), "Go to {shop domain}" (opens the shop in a new tab) and "Cancel, it’s not for me" (releases). When the guest returns to the tab (`visibilitychange`), the sheet shows **Welcome back!** / "Did you order it on {shop}?" with a "Delivery address & phone" panel open by default (Name, Address on its lines, Phone, each with Copy), then "Yes, it’s ordered" → Tell step, "Not yet, take me back" (opens the shop again), "I changed my mind" (releases), and "It stays yours for 1 hour until you confirm. After that, it’s free for others again." A hold not confirmed in 1 hour is released by the endpoint on its next read (no cron needed).
- **FR-005 Chip-in flow.** "How much?" with the amount shown beside it ("$32 · 25% of $129"), pills 25% · 50% · Full (or "All that’s left") · Other; Other opens a field with a $ / % switch. Amounts are capped at what's left. "Send it with": each way from 107 FR-008 as a row: kind 1 "Open · $32" (olive, opens the built link), kind 2 "Open" (opens the link), kind 3 the number with "Copy"; hint built from the ways present ("Venmo and PayPal open with $32 and a note filled in. For Wero, send $32 to this number from your bank’s app. Cocon never handles the money."). Then "I’ve sent $32" records the chip-in and goes to the Tell step.
- **FR-006 Tell step.** "Tracking link or number (optional)" (buy only), "Your name", "Email or phone", "A word for {child or list name}" and the line "To keep the surprise, they see who it’s from after {event date}." "Send to {family display name}" or "Skip". Then **Thank you!** with "Back to the list".
- **FR-007 Guest identity.** No account. A random `guest_key` in the browser's storage lets a guest see and undo their own claims and chip-ins. Name and contact are optional and asked only at the Tell step.
- **FR-008 Undo.** "Undo" on the guest's own claim releases it (any status). A chip-in can't be undone from the page (money was sent); the family can remove it in the app (FR-010).
- **FR-009 What the family sees, when.** Taken / chipped-in amounts at once. Who, contacts, tracking and messages: right away when Surprise mode is off; with Surprise on, after the event date (00:00 the day after, family time zone), or right away when the list has no date.
- **FR-010 Family side.** On the gift's page in the app (107 list): "Taken" with, when visible, who, tracking and message; chip-ins listed with amount, app and name. A member can "Free this gift" (releases a claim) or "Remove this part" (deletes a chip-in), each with a Dialog.
- **FR-011 Rules in the database.** One active claim (held or ordered) per gift; no claim on a gift that has chip-ins; chip-ins can't exceed the price when it's known; held claims past `held_until` count as released. Enforced in the endpoint and by constraints/triggers.
- **FR-012 Limits.** Per guest key: 10 claims and 10 chip-ins per hour; per link: the 106 limit.

## Success criteria

- **SC-001** Two guests tapping "I’m getting this" on the same gift at once: one gets it, the other sees "Taken" (race test).
- **SC-002** A hold not confirmed within 1 hour is free for others on the next page load.
- **SC-003** With Surprise on and an event date ahead, no app screen, endpoint response to a member, or MCP read shows a guest's name, contact or message.
- **SC-004** The amount on every chip-in button and link equals the amount shown next to "How much?", for 25%, 50%, Full and Other in $ and %.
- **SC-005** The page works with no cookies other than the guest key, and without JavaScript errors on Safari iOS 17+ and Chrome Android.

## Tracking (PostHog)

| Event | When | Properties |
| --- | --- | --- |
| `gift_claimed` (server) | a hold starts | `case` (1–4) |
| `gift_claim_confirmed` / `gift_claim_released` (server) | ordered / released | `reason` (guest, expired, family) |
| `gift_chip_in_sent` (server) | "I’ve sent" | `kind` (fill, link, copy), `share` (25, 50, full, other) |
| `gift_tell_sent` (server) | Send on the Tell step | `has_message` (bool) |

Guest events carry no names, amounts or contacts.

## Warnings and errors

- Gift taken while the sheet was open: "Someone just took this gift." and the sheet closes.
- Link stopped: the 106 "no longer shared" page.
- A payment link fails to open: the way's value stays visible with Copy.

## Decisions

- The guest's name is optional and asked only at the end. *(default accepted)*
- With no event date, the family sees guest notes right away. *(default accepted)*
- No auto-redirect and no countdown to the shop; no auto-copy of the address. *(changed by Gabriel on the canvas)*
- A hold lasts 1 hour until the guest confirms. *(changed by Gabriel on the canvas)*

## Changelog

- 2026-12-15: Written from the Lists design hand-off (cocon-lists-handoff-20261215).
- 2026-12-17: Built. `gift_claims`, `gift_chip_ins` (read by members only through `gift_claims_visible` and `gift_chip_ins_visible`; `free_gift_claim`, `remove_gift_chip_in`), guest writes through `shared-list` (`claim`, `confirm`, `release`, `chip_in`, `tell`), new `AmountPills`, `ValueActionRow` and `DisclosureRow`; `GiftCard` takes a footer and a raised bar. As built: the date reads in the app's long format ("Sunday, Jan 10"); the family is "Gabriel & Eva" from the members' first names; with Surprise off the banner drops "won’t see who" and the Tell step drops the surprise line; the hold starts when the sheet opens on Buy it (so the delivery details can show), and switching to Chip in lets it go; the sheet opens on "Welcome back!" by itself when the guest returns with a hold; amounts are whole units (Full is what's left); the amount pills are the app's `Choice` pills; the delivery row has the home icon (no truck in the icon set); "A word for {list name}"; the chip-in hint is built from the kinds of ways the family added; the family side's copy ("From guests", "Free this gift", "Remove this part") is new, from FR-010; `gift_claim_released {reason: family}` is sent by the app (members free a gift through RLS, not the endpoint); guests get 10 claims and 10 chip-ins per hour per link, and only a browser that opened the link can write (security review); a gift chipped in up to its price shows "Taken" on the guest page; the banner says "Gabriel and Eva" (the sheet "Gabriel & Eva", as drawn); "Remove this part" keeps the row (`removed_at`, who in `updated_by`) and stops counting it; with Surprise hiding who, the name a guest gives doesn't reach the share sheet's "opened by" either (SC-003 over spec 106's NC-4 default). Did 032-later L239; added L241.
- 2026-12-17: Fix: a gift list's Share sheet had no "Let guests say “I’m getting this”" switch (spec 106 FR-002), so every gift link was made view only and the guest page showed no buttons. The switch is there now, on by default; a link made before stays view only until it's turned on in Share.
- 2026-12-18: Changed by Gabriel. The gifts have no button: tapping one opens its sheet, which shows the note and "Buy on {shop}" and/or "Chip in", or, when the guest can't give it, why (someone has it, fully chipped in, list closed). Opening the sheet holds nothing; the hour's hold starts on "Buy on {shop}" (which opens the shop) or on "Chip in" (a new claim kind `chip`, `gift_chip_hold`, op `chip_hold`): while it lasts nobody else buys the gift or chips in; "I’ve sent" records the part and ends it; the family never sees a chip hold. Chip in is a page in the sheet's place (sheet to sheet) and its Back lets the hold go. "Cancel, it’s not for me" and the Buy it | Chip in switch are gone; case 4's "I’m getting this" is in the sheet and goes on to Tell. The banner is only "{family} won’t see who gives what." (Surprise on); a closed list (spec 107) shows "Closed" and refuses every guest write (`read_only`). The sheet's ✕ stays at the top beside the photo.
- 2026-12-24: Changed by spec 113. Out of Gift list mode guests only look: no taking, chipping in, address or date, and the sheet's button is "See it on {shop}". Tags filter the guest page.
