# 113 — Wish lists, tags and link previews that read more shops

**Status**: Built 2026-12-24 · **Depends on**: 107 (gift lists), 108 (guest page), 111 (list tools), 023 (recipe tools)

Gabriel's feedback: a "Gift ideas" list is also where a family keeps products it means to buy (furnishing a home), so it is now a **Wish list**. Letting others buy from it is a mode, **Gift list mode**, which replaces the Surprise mode switch. Items carry **tags** to filter by. More shops' pages can be read. Assistants write in the member's language and don't ask how many a recipe serves.

## Functional requirements

- **FR-001 Wish list.** The list type `gift` reads "Wish list" (fr "Liste d’envies", es "Lista de deseos") and its entries "items" everywhere the family sees them. Tables, routes, events and tool names keep `gift`.
- **FR-002 Gift list mode** (`settings.gift_mode`, `set_gift_mode`). Off by default on a new list (a switch in New list and in List settings); a list without the setting is on, so lists made before keep working. **On**: everything of 107 and 108 (date, ways to chip in, delivery, guests taking items). **Off**: List settings hides those (their values are kept); the item form has no "Let guests chip in" and its note reads "Note"; guests with the link only look ("See it on {shop}"). The database enforces it: `shared_list` gives no ways, delivery, date or taken state, every guest write is refused, and `gift_statuses` is empty.
- **FR-003 Surprise is part of the mode.** The Surprise switch is gone. With a date, the family sees "Taken" but not who until the day after the date or until the list is closed; without a date, who shows at once (108 FR-009 as it was). A list that had turned Surprise off keeps it off.
- **FR-004 Tags** (`gifts.tags text[]`, up to 10 of 30 characters each, no duplicates whatever the case or accents). The item form has a Tags field: the list's tags as pills to tap, and "New tag". The list page and the guest page show a pill per tag after All (and Still needed). A tag is written as the list first wrote it (`cleanTags`), and disappears with its last item. Typed content: never translated.
- **FR-005 Tags in assistants.** `get_gifts` returns the list's tags and each item's, and filters by `tag`; `add_gifts` and `update_gift` take `tags`; a new `tag_gifts` sets the tags of up to 100 items in one call. All reuse the list's own spelling. `create_list` takes `gift_mode` (left out: on with an `event_date`, off without). One activity entry per call, with Undo.
- **FR-006 Link previews** (replaces 107 FR-010's limits). `gift-preview` reads JSON-LD (mended when broken), microdata, Open Graph and Twitter tags, then the title; prices as text in any of the three languages; http photos over https; the page's own charset. It asks once as a link preview and, if that gives too little, once as a browser; both name Our Cocon. 9 s in all (5.5 s a try), 6 redirects each checked as before, the first 3 MB of a page, photos up to 5 MB. Tracking parameters are left out of the request. A shop's robot check is never answered or worked around: the item gets the name written in its address when there is one (`unread` says why), and the form says "Filled in what the shop shares. Add the rest yourself."
- **FR-007 Recipes from assistants.** `serves` left out by the member and the source: the assistant picks a sensible number and says which. Everything saved is in the language the member speaks, ingredients included ("Farine de blé"); the catalog matches French and Spanish names. The line parser reads cl and dl as ml, and "1,5 kg".

- **FR-008 A picture from an assistant** (2026-12-26). `add_gifts` and `update_gift` take `image_url`, the https address of a JPEG up to 5 MB, for shops our server can't read. It is fetched through `gift-preview` (`op: 'photo'`: same address checks, 30 an hour) and stored as the item's photo. In `add_gifts` it wins over the page's photo; one that can't be used leaves the page's photo, if any, and the reply's `check` says so. In `update_gift` one that can't be used changes nothing. Undo brings back the photo it replaced: the nightly job keeps that file for 8 days.
- **FR-009 Paste a picture** (2026-12-26). Add and Edit item: a "Paste" tile beside Upload takes the copied picture, then the same square crop. On the web, Ctrl/⌘ + V anywhere in the form does the same, unless text was copied. Nothing copied, or pasting not allowed: "No picture to paste. Copy one first, and allow pasting if asked."
- **FR-010 The item's sheet** (2026-12-27). In the family's list, tapping an item opens a sheet like the guest's, not Edit item: photo, name, price and shop, Taken and what's chipped in as on the card, the note, then "See it on {shop}" (only with a link; opens the shop outside the app), "Edit item" (the full form) and "Delete item" (as in the form: at once, with Undo; off when offline).

## Success criteria

- **SC-001** With Gift list mode off, a guest's request returns no way, address, date or status and can write nothing (`113_wish_lists.test.sql`).
- **SC-002** Kave Home and The Chef's Press links fill in name, price and photos (checked against the live pages on 2026-12-24). Zara and La Redoute refuse every automated visitor (HTTP 403): Zara's name comes from its address, La Redoute's address has none.
- **SC-003** `gift-preview` still refuses `http://169.254.169.254`, `https://localhost` and a redirect to a private address (tests).
- **SC-004** `tag_gifts` and tagged `add_gifts` calls reuse a tag the list has, whatever the case, and undo in one tap (integration test).

## Tracking (PostHog)

- `gift_list_settings_changed`: `field` gains `gift_mode`. `gift_preview_failed` is also sent when only the address gave a name. No tag text is ever sent.
- A pasted picture counts as `photo: 'own'` in `gift_added`. No new events.

## Changelog

- 2026-12-24: Built.
- 2026-12-24: Fixed: a wish list saved on the device before tags existed crashed the app when opened (its items have no `tags`). They now count as having none until the fresh list loads.
- 2026-12-25: The same crash left a shared list's page (`/l/<token>`) blank in browsers that had opened it before tags existed: they keep its last copy. Same fix; tested on the shared page too.
- 2026-12-26: Changed by Gabriel. Assistants can send an item's picture (`image_url`, FR-008; migration `assistant_gift_photo`), and Add and Edit item can paste a copied one (FR-009).
- 2026-12-27: Changed by Gabriel. Add and Edit item: the photo hint shows only with two or more photos to choose from; Paste link, Fetch again and Open link sit right under the link box, above the callout.
- 2026-12-27: Fixed pasting from Safari on iPhone. On the web, Safari on iPhone can give only the copied picture's address: it is then fetched through `gift-preview` (`op: 'photo'`). One that can't be had says "That picture can't be pasted here. Save it to your photos, then add it."
- 2026-12-27: Fixed pasting in the iPhone app, which said "No picture to paste" at once for a picture iOS doesn't take as one: its address is fetched through `gift-preview` too. Pasting refused in the phone's settings says "Pasting isn't allowed. Allow it for Our Cocon in your phone's settings, then try again."
- 2026-12-27: Changed by Gabriel. Tapping an item in the family's list opens a sheet (see it on the shop, edit, delete) instead of Edit item (FR-010). No new events or copy.
- 2026-12-28: Changed by Gabriel. The tag filters scroll sideways when they don't fit, on the wish list and on its shared page. Add and Edit item: a "Photo" title above the photo and its strip sets them apart from the link; the saved photo loses its "Photo" pill. No new events or copy.
