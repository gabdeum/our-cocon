# 107 — Gift lists

**Status**: Built 2026-12-16 · **Depends on**: 105 (lists), 106 (share links), 014 (photo upload and bucket pattern), 065 (sheets on larger screens)

A **Gift ideas** list: gifts with a photo, name, price, shop link and a note, added by pasting a shop link. The family sees what's taken (without names in Surprise mode). This spec is the family side: the list, adding and editing gifts, the list's settings, and the ways guests can chip in. The guest page is spec 108. Layout and copy: `design/ui/OC-Lists.md` § Gifts (binding), sources `OC-Gifts`, `OC-GiftAdd`, `OC-GiftSettings`, `OC-GiftChipInWays`, `OC-GiftChipInAdd`.

## Functional requirements

- **FR-001 Gifts table.** New table `gifts` (`add-table` skill): `list_id`, `name` (1–120), `price_cents` (nullable), `currency` (ISO 4217, nullable), `shop_url` (nullable, https only), `shop_name`, `photo_path` (nullable, storage), `note` (Markdown, ≤ 1 000), `most_wanted` boolean, `chip_in` boolean, `position`, `deleted_at`, usual stamps. Claims and chip-ins are spec 108's tables.
- **FR-002 Gift list settings** (`settings` of the list, Zod `GiftListSettings`): `event_date` (optional date), `layout` (`boxes` default | `list`), `surprise` (default **true**), `chip_in` (default true, only effective once at least one way exists), `ways` (FR-008), `delivery` (`name`, `address` multi-line, `phone`, all optional).
- **FR-003 Gift list page.** Per `OC-Gifts`: TopBar (back, Share, List settings), eyebrow "Gift ideas", title, a line "{date} · {n} ideas · {n} taken", a Surprise mode callout "Surprise mode: you won’t see who took what." when on, filter chips All · Still needed, then gifts as **Boxes** (2-column cards: photo, Most wanted tag, Taken tag, name, price) or **List** (rows), as set in settings; "Add a gift" button. Taken gifts show "Taken" (Surprise on) or "Taken by {name}" (off), and chip-in progress ("$45 of $180") when guests chipped in.
- **FR-004 Add a gift from a link.** Per `OC-GiftAdd`: "Link to the product" field; pasting a link calls a new Edge Function `gift-preview` that fetches the page and returns name, price, currency, shop name and up to 8 image URLs (from JSON-LD `Product`/`Offer`, then Open Graph, then `<title>`). While it runs: "Looking at the page for the photo and price…" with skeletons; then the callout "Filled in from the shop. Check it looks right." Every field stays editable. Typing a gift by hand without a link works too.
- **FR-005 Photo.** One big photo, then a strip: an "Upload" tile first (photo library or camera, existing `PhotoField`/`PhotoCrop` flow), then the shop's photos. Tapping one selects it (olive border, ✓) and shows it big ("From the shop" / "Your photo"). On save, only the picked photo is copied into the family's `gift-photos` bucket (resized like recipe photos); the others are dropped. Hint: "Tap a photo from the shop to use it, or add your own. Only the one you pick is kept."
- **FR-006 Gift options.** One white card: **Most wanted** switch ("Shown first, with a tag") and **Let guests chip in** switch, starting from the list's setting; hint "Same as the list (on). Guests can pay part of it." or, when changed, "Only this gift. Guests can pay part of it." / "Only this gift: guests can only buy it." Then "Note for guests" (Markdown, shown to guests on the gift, 108).
- **FR-007 Gift list settings sheet.** Per `OC-GiftSettings`: Name, Who sees it, **Date** (optional, new: the canvas showed the date but no field; place it under Name), Show gifts as (Boxes · List, hint "The family and people with the link see it this way"), Surprise mode switch ("The family sees “Taken”, not who’s getting it"), Let guests chip in switch ("Guests can pay part of a gift instead of buying it. Each gift can change this.") with a row "{n} ways to chip in" → Ways to chip in, Delivery address (textarea, optional), Phone for the delivery (optional), hint "Shown only to a guest who’s buying a gift, with Copy buttons", Delete list. The chip-in switch is disabled with "Add a way to chip in first" until a way exists.
- **FR-008 Ways to chip in.** Page per `OC-GiftChipInWays`; "Add another way" opens a sheet per `OC-GiftChipInAdd` grouped in three kinds. Each way stores `{ app, value }`; the app decides the kind, the field label, placeholder and hint:
  1. **Amount filled in**: PayPal (PayPal.Me name → `https://paypal.me/{name}/{amount}{CUR}`), Venmo, United States (username → `https://venmo.com/{name}?txn=pay&amount={amount}&note={note}`).
  2. **Opens your pay link**: Revolut (`revolut.me/…`), Lydia, Mercado Pago, Another app (any https link). Guests type the amount.
  3. **Guests copy your number**: Wero, Bizum, Zelle (phone or email).
  An app is offered once (except Another app); added ones show "Added". Validation: PayPal and Venmo names `[A-Za-z0-9_.-]{1,40}`, links https only, phone/email checked by format. Footer: "Cocon never handles the money. Only share what you’re happy for anyone with the link to see."
- **FR-009 Link builders in one place.** `packages/schemas` (or `packages/data`) exports `chipInLink(way, { amount, currency, note })` and the app list, used by the app and the `shared-list` endpoint; unit-tested per app. Note text: "For {list name}: {gift name}".
- **FR-010 `gift-preview` safety.** Fetches only `https` URLs on ports 443, resolves DNS and refuses private, loopback and link-local addresses (and re-checks on redirects, max 3), 5 s timeout, 2 MB cap, a plain User-Agent "OurCocon/1.0 (+https://ourcocon.com)", 30 calls per member per hour. Returns text fields and image URLs only; never stores the page. Security review required (CLAUDE.md).
- **FR-011 Medium and expanded.** Boxes: 3 columns from 600, 4 in the expanded right pane. Sheets per spec 065.
- **FR-012 Copy and languages.** All copy in en/fr/es. App names are not translated.

## Success criteria

- **SC-001** Pasting a product link from three common shops (one with JSON-LD, one with only Open Graph, one with neither) fills what the page has and leaves the rest empty, in under 5 s.
- **SC-002** `gift-preview` refuses `http://169.254.169.254`, `https://localhost`, a redirect to a private IP and a 10 MB page (tests).
- **SC-003** With Surprise mode on, no family screen, search result or MCP read shows who took a gift.
- **SC-004** `chipInLink` builds the right link for each app and amount (unit tests), and Copy-kind apps return no link.
- **SC-005** Only the picked photo exists in storage after saving.

## Tracking (PostHog)

| Event | When | Properties |
| --- | --- | --- |
| `gift_added` | Save a new gift | `from_link` (bool), `filled` (array: photo, name, price), `photo` (shop, own, none) |
| `gift_preview_failed` | `gift-preview` returns nothing usable | `reason` (timeout, blocked, no_data) |
| `gift_list_settings_changed` | any setting | `field` |
| `chip_in_way_added` / `chip_in_way_removed` | Ways to chip in | `app`, `kind` |

No shop URLs, gift names or payment handles are sent.

## Warnings and errors

- Link not readable: callout "We couldn't read that page. Add the details yourself." and the fields stay empty.
- Not a link: "That doesn't look like a link."
- Photo upload fails: the existing photo error toast; the gift saves without a photo.

## Decisions

- The event date is an optional field on gift lists. *(default accepted)*
- Surprise mode is on by default for every gift list. *(default accepted)*
- Our own server reads the shop page; no outside service. *(default accepted)*
- Currency comes from the shop page; chip-in amounts use the gift's currency, else the device region's. *(default accepted)*
- No colour or size options from the shop: preferences go in the note. *(changed by Gabriel on the canvas)*
- The Venmo link format is undocumented: if it stops working, Venmo falls back to Copy (kind 3) with no other change. *(design call)*

## Changelog

- 2026-12-15: Written from the Lists design hand-off (cocon-lists-handoff-20261215).
- 2026-12-16: Built. `gifts` table (soft delete, kept 30 days as constitution VI says; one gift per photo), private `gift-photos` bucket with storage RLS by list, `set_list_settings` (merges into the list's settings), the `gift-preview` Edge Function (pages and the picked shop photo, 30 of each per member per hour, behind the Caddy allowlist; infra VERSION 22), the gift list page, Add a gift / Edit gift, gift List settings and Ways to chip in. New components `GiftCard`, `PhotoStrip`, `ChipInWayRow`; Tag's `ink` tone; PhotoCrop's `aspect`; size token `gift-photo`. Deviations: the shop photo is copied when the gift is saved (the server fetches its bytes, the app resizes and stores it, FR-005); "{n} taken", the Taken tag and Still needed's filtering wait for 108's claims; the ways count is a link under the switches card, not inside the hint; Ways to chip in is a full-screen page; the note for guests is a plain multi-line field (Markdown typed in it still shows); the gift's chip-in hint has an off state the canvas lacks ("Same as the list (off). Guests can only buy it.", on purpose); the nightly purge removes gifts deleted over 30 days ago and unused gift photos. After the security review: `set_list_settings` takes only a gift list's keys and only on gift lists (spec 108 must still check the values on the server before a guest sees them); no gift on a deleted list; gift-preview refuses a page whose DNS lookup fails, more special IPv6 ranges, and reads pages without regex backtracking. Gift activity rows (for an assistant's Undo) come with spec 111.
- 2026-12-17: Fix: List settings opened from a gift list's top bar stayed on top of Ways to chip in and took every tap, so the app looked stuck. It now goes before that screen opens and comes back on Back.
- 2026-12-18: Changed by Gabriel. A new gift list shows its gifts as a List (Boxes stays for lists that chose it). List settings gain "Close the list" (`settings.closed_at`; `gift_list_settings_changed` field `closed`): guests can still look but can't take gifts or chip in, and Surprise mode shows who gave what, as after the date. The Ways to chip in picker is one list: Custom (any app) first, then by region, apps that fill in the amount above pay links and copy-a-number apps (no group headings).
- 2026-12-18: Changed by Gabriel. Add and Edit gift gain a "Currency" picker beside Price (Shop moves to its own line): the sheet "Price in" lists the device's currency first, then USD, EUR, GBP, CAD and the rest A to Z, each with its name where the device knows it. Before, the currency came only from the shop's page or the device.
- 2026-12-17: Changed by Gabriel. Add and Edit gift: "Paste link" under the empty link field (reads the clipboard, then the page); with a link, "Fetch again" and a new "Open link" side by side (new icons `paste`, `external`). A card of switches only (Most wanted and Let guests chip in, List settings' cards) has padding 4 16 and no gap, so its rows no longer sit 30 into it: the Card does it for every card of `SettingRow`s.
- 2026-12-24: Changed by spec 113. "Gift ideas" is "Wish list"; Gift list mode replaces the Surprise mode switch; items have tags; `gift-preview` reads more shops with new limits (113 FR-006 replaces FR-010's 5 s, 2 MB, 3 redirects and User-Agent; SC-002's 10 MB page is now cut at 3 MB). Fix: "Open link" on an item crashed the app.
