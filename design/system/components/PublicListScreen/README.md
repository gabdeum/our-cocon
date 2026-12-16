# PublicListScreen

The frame of a shared list's public page, `/l/<token>` (spec 106 FR-006): what a guest without the app or an account sees. Spec 106 puts a classic list in it; gift lists (108), movies (109) and places (110) put their own views in the same frame. Drawn in OC-GiftGuest and the guest view of OC-Places.

## Specs

| Part | Spec |
| --- | --- |
| Page | surface-page, padding 24 top, 20 sides (24 from 600), 40 bottom; content 720 wide at most (`layout-list-body`), centred |
| Address pill | radius pill, surface-soft, padding 8 × 16; lock icon 14 ink-muted, gap 6; the address 13/700 ink-muted on one line, centred |
| Eyebrow | overline, ink-muted: "Shared by Gabriel & Eva"; an optional sage Tag at its right ("View only") |
| Title | titleLg (28/900), heading level 1; an optional sub-line 15/600 ink-muted under it |
| Content | the list type's own view, gap 14 |
| Footer | 13/700 ink-muted, centred, 8 above: "View only · shared until Sunday at 23:59 · Made with Our Cocon"; with no end, "… shared until they stop sharing · …" |

## States

A state with no list ("This list is no longer shared.", loading, couldn't load) keeps the address pill and leaves out the eyebrow, title and footer.

## Rules

- No tab bar, no rail, no header bar: it isn't the app.
- The address pill's screen-reader name is "Page address: …".
- The page is `noindex`.
