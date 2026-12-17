# OC-Lists: the Lists tab and its list types (binding)

For specs 105–110. Designed on the claude.ai canvas "Our Cocon — Lists, final" from main @ 5eafbb7. When this doc and a screen source disagree, this doc wins. When either disagrees with an existing component's behaviour, the existing component wins: keep it and tell Gabriel.

## Screen sources

| Source | Shows | Spec |
| --- | --- | --- |
| `OC-Lists.dc.html` (tweak `fewLists`, `menuOpen`) | Lists tab, compact: Pinned / All lists, search, chips, ⋮ menu sheet | 105 |
| `OC-ListsRowMenu.dc.html` | the ⋮ menu sheet open (compact) | 105 |
| `OC-Lists-Medium.dc.html`, `OC-ListsRowMenu-Medium.dc.html` | Lists at 768; the ⋮ menu as a popover | 105 |
| `OC-Lists-Wide.dc.html` | Lists column + Groceries beside it at 1280 | 105 |
| `OC-ListNew.dc.html` | New list sheet | 105 |
| `OC-ListSettings.dc.html` | List settings sheet | 105 |
| `OC-ListClassic.dc.html` (tweak `checklists`: one / several / none), `OC-ListClassicSeveral.dc.html`, `OC-ListClassicNone.dc.html` | Classic list, three bottom-bar cases | 105 |
| `OC-ListClassicEdit.dc.html` | Classic list editor (formatting bar, ✓) | 105 |
| `OC-ListClassic-Wide.dc.html` | Classic list beside the Lists column | 105 |
| `OC-ListShare.dc.html` | Share a list sheet | 106 |
| `OC-Gifts.dc.html` (tweak `layout`) | Gift list, Boxes or List | 107 |
| `OC-GiftAdd.dc.html` | Add a gift from a link | 107 |
| `OC-GiftSettings.dc.html` | Gift list settings | 107 |
| `OC-GiftChipInWays.dc.html`, `OC-GiftChipInAdd.dc.html` | Ways to chip in, and the app picker | 107 |
| `OC-GiftGuest.dc.html` (tweaks `layout`, `chipIn`) | Shared gift list, guest page | 108 |
| `OC-GiftGive.dc.html` (props `kind`, `step`, `mode`) and its wrappers `OC-GiftGiveShop`, `-ShopBack`, `-ShopTell`, `-Chip`, `-Money`, `-MoneyTell` | The guest's sheet after tapping a gift's button, every case and step | 108 |
| `OC-Movies.dc.html`, `OC-Movies-Medium.dc.html` | Movies & series list | 109 |
| `OC-MovieDetail.dc.html`, `OC-MovieFilters.dc.html` | Title page, Filters | 109 |
| `OC-Places.dc.html` (prop `guest`), `OC-Places-Wide.dc.html` | Places map | 110 |
| `OC-PlacesAddPhotos.dc.html` (tweak `found`), `OC-PlacesAddPhotosMissing.dc.html` | Add photos, with and without EXIF | 110 |
| `OC-PlaceAdd.dc.html` (prop `mode`), `OC-PlaceAddPin.dc.html` | Add a place: search, or a dropped pin | 110 |
| `OC-PlacesTrip.dc.html` (prop `guest`) | A trip | 110 |
| `OC-PlacesShared.dc.html`, `OC-PlacesTripShared.dc.html` | Public views of the map and a trip | 110 |

**New and binding**: everything inside the list screens and sheets above: layouts, copy, states, the ⋮ menu contents, the bottom-bar rule of classic lists, the Watched eye, the gift guest flow, the ways to chip in, the Places map layout.
**Placeholders, keep the app's real version**: tab bar and nav rail (only the Lists tab replacing Groceries is new), TopBar, BottomSheet / popover chrome, Dialog, ListRow, Switch, SegmentedControl, Pill, `NoteText`, `NoteFormattingToolbar`, the Add a link sheet, the iOS keyboard, the Groceries screen (`OC-Groceries` is its source, unchanged), sample data.

## Design system check

- **Existing, unchanged**: TopBar (round 40 buttons, max 2 actions), BottomSheet `kind="menu"` and `kind="flow"` (spec 065), ListRow with `action` (the ⋮ uses `icon: 'more-vertical'`, as grocery rows do), Button (incl. `danger`), Dialog, Toast with Undo, Switch, SegmentedControl, Pill, TextField, LinkField, ShareTile, Callout, PhotoField / PhotoCrop, NoteText, NoteFormattingToolbar, NotesField, PublicScreen, IconButton `round`.
- **Existing, changed**: the tab bar: on phones Lists replaces Groceries; from 600 the tab bar and rail show both, Groceries then Lists (105); Menu › Apps keeps the Groceries tile and adds a Lists tile after it (105); the grocery share sheet becomes a list share sheet with a type-specific switch (106); Groceries becomes a pushed screen with "Back to Lists" (105).
- **New components** (use the `add-component` skill): `ListTypeIcon` (40 tile, radius 12, per-type tone and icon), `GiftCard` (box and row layouts), `ChipInWayRow`, `AmountPills` (25 · 50 · Full · Other with the $/% field), `WatchedButton` (round eye, three states: ready, greyed "Already marked watched today", and pressed feedback), `MapView` wrapper (Apple MapKit on iPhone, MapKit JS on web; Google inside it later for Android; pins: photo thumbnail, place pin with kind icon, cluster), `PhotoStrip` (Upload tile + selectable thumbnails).
- **Drift settled (code wins)**: old canvas tab order, 44 px header buttons and 3-action headers, raw Markdown box, full-screen share page and pill search were all replaced by the code's patterns. The canvas's ⋮ was first drawn as a dropdown; Gabriel moved it to the menu sheet, which is what the app does everywhere except a Plan's ⋯.

## Lists tab (105)

- Title "Lists" (32/900), olive "New" button (44, radius 999, plus icon). Search and chips only from 6 lists (`fewLists` tweak hides them).
- Search field: 54, radius 16, 2 px `line-strong` border (olive when typing), search icon, placeholder "Search lists and what’s in them" (wide) / "Search lists" (compact), hint "Try “Pugh” or “tap washer”". Chips 40, 14 px, ink when selected, soft otherwise.
- Sections: overline headings "Pinned", "All lists" (13/900 uppercase ink-muted), rows inside one white card (radius 22) with 1.5 px `line` dividers. Row: type tile 40, name 16/800, detail 13/700 ink-muted, ⋮ (36 × 44, radius 12, honey while its popover is open).
- Search results: matched words in a honey `mark` (radius 6), 2 per list then "+N more in this list"; result line "N lists · N items match"; empty state as in spec 105 FR-005.
- ⋮ menu sheet: title = the list's name, then a white card with rows **Share** (share icon, chevron), **Pin to top / Unpin** (pin icon), **List settings** (sliders icon, chevron), then the outlined red **Delete list** button with the trash icon. Icons 22 olive. Groceries: Share and Unpin only. From 600: popover 360 wide with a 14 px arrow at the ⋮'s centre (spec 065 FR-002).

## Classic list (105)

- Header: TopBar back "Lists", Share, List settings. Title 28/900. "Edited by Eva · 2 h ago" 13/700. Progress pill "3 of 7 done" (sage) only when the body has checkboxes.
- Body: `NoteText` as on Plans and To-dos; paragraphs are plain text (no tap action).
- Bottom bar, fixed above the home indicator:
  - exactly one checklist → "Add to the checklist" field + olive add button;
  - none or several → "Edit the text" (soft honey bar, pencil icon) opening the editor.
- Hint at the end of the body, 13/600 ink-faint, centred: "Press and hold the text to edit it" (touch) / "Double-click the text to edit it" (pointer); only in the one-checklist case, until the member has edited a list once.
- Editor: TopBar with back and a ✓ round button (check icon, olive), "List name" field, body field with the formatting bar above the keyboard.

## As built (105, 2026-12-16)

What shipped, where it differs from the sources above or fills in what they leave open:

- ⋮ menu: Share shows on Groceries only until spec 106 shares lists (build plan NC-5); on a classic list the menu is Pin to top / Unpin, List settings, Delete list. Icons: `pushpin` for Pin/Unpin, `settings` for List settings (no sliders icon in the set).
- Classic list top bar: List settings only until 106 adds Share. Progress is a sage Meta chip with a check icon. The bottom bar sits on the page colour with the TopBar's shadow, no hairline.
- New list: only "List" is offered until 107, 109 and 110 ship their types (NC-13); the selected card ends with an olive check.
- List settings: the name saves when the field is left; Who sees it saves at once. On someone else's family list, Only me is off with the hint "Only the person who made this list can make it Only me." (the database refuses it too).
- Editor: back with changes asks "Discard your changes?" (Discard / Keep editing). A save that fails keeps the editor open.
- Search: when the whole query is in a line ("tap washer"), all of it is marked; otherwise its first word.
- Groceries below 600: the tab route `/groceries` is kept, hidden from the bar, with a round "Back to Lists" button above the title and Lists selected (NC-1). From 600 to 959 tapping Groceries in Lists switches to the Groceries tab; from 960 it opens beside the Lists column (NC-7).
- Lists column from 960: 380 wide (`layout-panel-max`). Body cap from 600: 720 (`layout-list-body`).

## Sharing (106)

- Sheet title "Share “{name}”". How long pills as 072; **Until I stop** preselected for lists.
- Switch by type: classic "Let people edit it" / "They can tick boxes"; gift "Let guests say “I’m getting this”" / "So nobody buys the same gift"; movies, places, trips: none.
- Link pill text `ourcocon.com/l/{token}`; status line "Until you stop sharing · opened by Mamie Claire and 3 others" (or "Ends …" per 072).
- Public pages: eyebrow "Shared by Gabriel & Eva", footer "View only · shared until {date} · Made with Our Cocon"; 720 max width from 600.

### As built (106)

- **Where Share is**: the row ⋮ (first item) and the list's top bar (share icon, "Share {name}"), on Groceries and family lists; never on Only me lists. Route `/lists/[id]/share` (sheet; centred card from 600); Groceries keeps `/groceries/share`.
- **Sheet** (`ShareLinkSheet`, the 072 sheet generalised): title "Share “{name}”"; sage callout "Anyone with the link can see the list as it changes, without an account." plus " They can tick boxes." with editing on (gift lists: " They can say what they’re getting."; the canvas's "you won't see who" is left out, since Surprise mode can be off); How long pills, **Until I stop** selected before a link exists; switch card "Let people edit it" / hint "They can tick boxes" (classic; none for movies and places); Link field `app.ourcocon.com/l/{token}` (NC-11) with Create link / Copy link; the status line under it: "{Ends today at 23:59 | Ends Sunday at 23:59 | Until you stop sharing} · {Not opened yet | opened by 1 person | opened by 3 people | opened by Mamie Claire | opened by Mamie Claire and 3 others}" (a name once a guest gives one, 108); Message · Email · More send "{name} — {link}"; "Copy as text" copies "{name}", a blank line, then the body with boxes as ☐ / ☑ ("List copied"; empty: "Nothing on the list yet."); "Stop sharing this link" with the 072 dialog.
- **Public page** `/l/[token]` (`PublicListScreen`): no address pill (the browser shows the address); eyebrow "Shared by Gabriel & Eva" ("Gabriel, Eva & Alex"; up to 4 members with the app; none: "Shared with you"), with a sage "View only" tag at its right when editing is off; the list's name (28/900); the body as the app shows it (Markdown, checklists), boxes tappable only with editing on; footer "View only · shared until Sunday at 23:59 · Made with Our Cocon" ("Shared until …" with editing on; Until I stop: "shared until they stop sharing"). 720 wide at most, centred. States: loading (skeleton), "This list is no longer shared." / "Ask the person who sent it for a new link.", "We couldn't open this list." / "Check your connection and try again." + Try again, "The list is empty.". Tick refused: warn toast "The list is view only now." / "The list just changed. Tick again." / "Too many changes for now. Try again later." / "Couldn't update. Try again."
- **Family side**: a guest's tick reads "Ticked via the shared link · 2 min ago" where "Edited by …" goes (NC-9). The "Shared" chip on Lists shows lists with a live link, Groceries included.

## Gifts (107, 108)

- List page: eyebrow "Gift ideas", title, line "Sat 10 Jan · 8 ideas · 3 taken", Surprise callout "Surprise mode: you won’t see who took what until the date or until you close the list." (closed: "This list is closed. Guests can look but can’t take gifts any more."), chips All · Still needed, Boxes (2 columns, card radius 22, photo 1:1, "Most wanted" honey tag, "Taken" ink tag) or List rows, "Add a gift" olive button.
- Add a gift: link field "Link to the product"; loading "Looking at the page for the photo and price…"; success callout (sage) "Filled in from the shop. Check it looks right."; big photo 200 high with a label pill "From the shop" / "Your photo"; hint "Tap a photo from the shop to use it, or add your own. Only the one you pick is kept."; strip of 64 × 64 tiles (Upload first, dashed; selected = 3 px olive border + ✓ badge); Name, Price, Shop; one white card with **Most wanted** ("Shown first, with a tag") and **Let guests chip in** (hint per spec 107 FR-006); "Note for guests".
- Settings and Ways to chip in: copy as in spec 107 FR-007 and FR-008. App picker, one list with no group headings (changed 2026-12-18): Custom "Any app with a pay link" first, then by region, apps that fill in the amount before pay links, then copy-a-number apps: PayPal "Everywhere", Venmo and Zelle "United States", Revolut "Europe", Wero "France, Germany, Belgium…", Lydia "France", Bizum "Spain", Mercado Pago "Mexico and Latin America". The Custom way's card says "Custom" (guests still read "Another app"). Each way card: app badge (36, radius 11, the app's soft tone, its initial), app name 17/900, trash, field label, input, one-line hint.
- Guest page: no buttons on the gifts (changed 2026-12-18, see Guest page below). Guest sheet steps and copy: as `OC-GiftGive` (`step` start / back / tell / done), except its Buy it | Chip in switch and "Cancel, it’s not for me", which are gone. Note box (first step only): soft honey, radius 16, overline "Note from Gabriel & Eva", the note 15/600. Amount readout beside "How much?": "$32 · 25% of $129". Pills 25% · 50% · Full (money case: "All that’s left") · Other.

### As built (107)

- **Gift list page** (`/lists/[id]` when the list is a gift list, `GiftList`): top bar back · Share (family lists) · List settings; eyebrow "Gift ideas" (overline, ink-muted), title 28/900, line "{date} · {n} ideas" ("Sun, Jan 10 · 8 ideas"; "1 idea"; no date: the count alone). "{n} taken" and the Taken tag come from spec 108's claims (see As built (108)). Sage callout with the view-only icon when Surprise mode is on. Chips All · Still needed (only once there are gifts). `GiftCard` boxes in 2 columns (3 from 600, 4 beside the Lists column) or rows, most wanted first, then in the order added. Empty: "No gift ideas yet." / "Paste a link from any shop, or type the gift in."; failed: "Couldn't load the gifts. Check your connection and try again." + Try again. Bottom bar: "Add a gift" (olive, plus). The Lists tab row reads "{date} · {n} ideas" and search finds gift names.
- **Add a gift / Edit gift** (`/lists/[id]/gifts/new`, `/lists/[id]/gifts/[giftId]`; full screen on a phone, a centred card from 600): FormBar Cancel · "Add a gift" or "Edit gift" · Save. "Link to the product" (placeholder "Paste a link from any shop"): a paste, leaving the field or Done reads the page; "Looking at the page for the photo and price…" callout with a 200-high skeleton; then sage "Filled in from the shop. Check it looks right." or warn "We couldn't read that page. Add the details yourself.", with a "Fetch again" link (also on a saved gift with a link); "That doesn't look like a link." under the field. Only empty fields are filled. Big photo (200 high, radius 22) with a white pill "From the shop" / "Your photo"; `PhotoStrip` (Upload tile, then your photo, the gift's saved photo and the shop's); tapping the picked tile again unpicks it; the hint under it ("Allow Our Cocon to use your photos in Settings to add one." when refused). Your own photo is cropped square. Name ("Give the gift a name."), Price and Currency side by side ("Type a price, like 129 or 129.99."; Currency is a `PickerField` opening the sheet "Price in": the device's currency, then USD, EUR, GBP, CAD, then A to Z, each row the code with its name, the picked one checked; 2026-12-18), then Shop, the white card with Most wanted and Let guests chip in (hint: same as the list on/off, or only this gift), "Note for guests" (multi-line, 1,000 characters), "Delete gift" (danger outline, editing only) → toast "Gift deleted" with Undo. A shop photo that can't be copied: the gift saves without it (or keeps its old one), toast "The photo didn't upload. The gift was saved without it.". Discard dialog "Discard your changes?".
- **List settings, gift list** (`ListSettingsSheet`): Name, Who sees it, **Date (optional)** (a picker field; the month in a sheet, "No date" clears it), "Show gifts as" Boxes · List with "The family and people with the link see it this way", one white card with Surprise mode and Let guests chip in (off, muted, hint "Add a way to chip in first" until a way exists), then a link "Add a way to chip in" / "{n} ways to chip in" → Ways to chip in (the canvas has it inside the hint; a link of its own keeps the switch row whole), Delivery address (multi-line) and Phone for the delivery, both "(optional)", hint "Shown only to a guest who’s buying a gift, with Copy buttons", a white card with the switch "Close the list" / "Guests can still look, but can’t take gifts or chip in. You see who gave what." (2026-12-18; off reopens it), Delete list. Surprise mode's hint: "The family sees “Taken”, not who’s getting it, until the date or until the list is closed". No "Edit the list" row. Every change saves on its own.
- **Ways to chip in** (`/lists/[id]/chip-in`, full screen): back "Back to List settings", title, lead "Where guests send their part. Pick an app and add your username or number."; a `ChipInWayRow` per way, checked and saved when its field is left (errors under the field: "Fill this in, or remove this way.", "Use letters, numbers, dots, dashes or underscores, up to 40.", "Paste your revolut.me link.", "Paste a link that starts with https://.", "Enter a phone number.", "Enter a phone number or an email."); the trash saves at once; dashed "Add a way" / "Add another way" (up to 12) opens the picker sheet "Add a way to chip in": Custom first, then the apps by region (above), each with its badge, name and where; an added app is greyed with an "Added" tag, except Custom. Footer "Cocon never handles the money. Only share what you’re happy for anyone with the link to see."

### As built (108)

- **Guest page** (`/l/[token]` when the list is a gift list, `SharedGiftList` on the 106 `PublicListScreen` shell): title, the date under it ("Sunday, Jan 10", the app's long date format), and with an editing link and Surprise mode on a context callout (gift icon): "Gabriel and Eva won’t see who gives what." (none with Surprise off; changed 2026-12-18). A closed list: tag "Closed" and the callout "Gabriel and Eva closed this list. You can still look, but gifts can’t be taken any more.". A view-only link: no callout. At the top right of every public page, a pill `SegmentedControl` English · Français · Español switches the page's language (2026-12-18). Gifts most wanted first, as rows (the default for a new list since 2026-12-18) or Boxes (2 columns, 3 from 600), each `GiftCard` a link that opens the gift's sheet, with no button; the guest's own shows a check with "You’re getting it" (or "You’re chipping in"); someone else's the "Taken" tag or, with Surprise off, "Taken by {first name}", dimmed. Chip-in gifts show "$45 of $180" and the `RaisedBar`. Empty: "No gifts on the list yet.". The page reloads when the tab comes back into view, and live with the family's changes.
- **The sheet** (`GiftGiveSheet`, `BottomSheet`): header `GiftThumb` 56, name, "{price} · {shop}", Close (✕ at the top right, beside the first line of the title). Changed 2026-12-18: opening the sheet holds nothing. It shows the note, then "Buy on {shop}" (olive; opens the shop, holds the gift for an hour and goes to "Welcome back!") and "Chip in" (soft beside Buy, olive alone; holds the gift for an hour and opens the **Chip in page** in the sheet's place, sheet to sheet, with Back), and the line "Tapping holds it for you for an hour, so nobody doubles up.". Buy is offered only while nobody has chipped in. When the guest can't give it, a soft box says why instead of the buttons: "Someone is getting this right now. If they don’t follow through, it’s free again within the hour." (held), "Someone is already getting this gift." / "{name} is already getting this gift." (ordered), "Guests have chipped in the whole price.", "Gabriel & Eva closed this list, so gifts can’t be taken any more.". The guest's own ordered gift: "You’re getting it" with "Undo". Copy as `OC-GiftGive` (start, back, tell, done). "Delivery address" `DisclosureRow` (home icon) opens Name, Address and Phone `ValueActionRow`s with Copy → "Copied" (honey, check); only the guest holding the gift gets the details. "Welcome back!" opens by itself when the guest comes back to the page with a hold of their own. **Chip in**: "{got} of {price} · {n} people chipped in" with the `RaisedBar` (md), `AmountPills` (25% · 50% · Full or "All that’s left" · Other with $ / %; whole units, never past what's left), "Send it with" ways as `ValueActionRow`s (Open · $32 for apps that fill the amount, Open for pay links, Copy for numbers; an app that doesn't open turns into Copy with a toast), the hint built from the kinds present ("Venmo and PayPal open with $32 and a note filled in. For Wero, send $32 to this number from your bank’s app. Cocon never handles the money."), then "I’ve sent $32" (records the part and ends the hold) and "It’s held for you for 1 hour while you send it. After that, others can chip in again."; Back lets the hold go; closing keeps it, and the page reopens on Chip in when the guest comes back. **Case 4** (no shop, no chip-in): "I’m getting this" in the sheet makes the gift the guest's at once, then Tell (no tracking field). **Tell**: "Tracking link or number" (shop only), "Your name", "Email or phone" ("Only Gabriel & Eva see it"), "A word for {list name}", and with Surprise on and a date ahead "To keep the surprise, they see who it’s from after {date}."; "Send to Gabriel & Eva" / Skip. **Done**: sage check tile, "Thank you!", "{gift} is yours." or "Your part is counted on the gift.", the note line, "Back to the list". Refusals as toasts: "Someone just took this gift.", "That’s more than what’s left. Pick a smaller amount.", "Too many changes for now. Try again later.", "The list is view only now.", "Couldn't save that. Try again.".
- **Family side**: the gift list page counts "{n} taken", shows the Taken tag ("Taken by Eva" once Surprise allows) and "$45 of $180"; Still needed hides taken and fully funded gifts. Edit gift gains a **From guests** section above Delete: the claim card (Taken tag, "A guest is ordering it. It’s held for them for up to 1 hour." / "A guest is getting it.", then "From {name}", Email or phone, Tracking and Their note once Surprise allows, else "Surprise mode: you’ll see who after {date}.") with "Free this gift", and a "Chipped in" card ("$32 · Venmo · Mamie Claire" per row) with "Remove this part"; each asks first in a `Dialog` ("Free this gift?" / "Remove this part?").

## Movies (109)

- Rows: poster 2:3 (radius 10), title 16/800, "{Movie|Series} · {genre}", "With {cast}", Watched eye button (44 round, olive outline; greyed after today's mark, `aria-label` "Already marked watched today"). Labels: "Watched today · 4×", "Last watched {date}". Segmented "To watch · Watched".
- Title page: as `OC-MovieDetail`; "Watched it today" button, watch log with member chips and "Other day", "Watch the trailer" last.

## Places (110)

- Map full-bleed; chips over it; "Add place" (white) and "Add photos" (ink) buttons bottom-right above the sheet; sheet tabs "Trips · 3" / "Places · 12". Place pins: ink teardrop with a white kind icon (restaurant fork-knife, shop bag, activity star, other dot); photo pins: round 44 thumbnails with a white ring.
- Add photos, Add a place, Trip: copy as in spec 110 and the sources.

## Width tiers

- Compact < 600: as drawn at 390.
- Medium 600–959: Lists in 2 columns; gifts 3 columns; movies 2 columns of rows; sheets → popover (menus) or centred card (flows) per spec 065.
- Expanded ≥ 960: rail with Lists; Lists column beside the open list (spec 067); Places: panel left, map right.
