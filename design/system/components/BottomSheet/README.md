# BottomSheet

A sheet that slides up over a dimmed screen for focused tasks: filters, scaling, the converter, sharing, picking groceries. From 600 wide it shows as a popover or a centred card instead (spec 065, `design/ui/OC-LargeScreens.md` § Sheets); its content and buttons don't change.

## Presentations

Each sheet declares its `kind` once; the window's tier picks the presentation (`sheetPresentation` in `packages/ui/layout.ts`).

| Tier | `kind: "menu"` (short choices) | `kind: "flow"` (default, longer tasks) |
| --- | --- | --- |
| compact (< 600) | bottom sheet | bottom sheet |
| medium, expanded | popover | centred card |

| Part | Popover | Centred card |
| --- | --- | --- |
| Box | 360 wide (≤ window − 32, `layout-popover`), surface-page, 1.5 `line` border, radius 22, `shadow-float`, padding 16, gap 12 | 540 wide (≤ window − 48, `layout-card`), max height window − 96 (the body scrolls), surface-page, radius 32 all round, padding 20 / 24 / 22, gap 16 |
| Place | 12 below the anchor; under its left edge when there's room, else its right edge 16 from the window's. Above the anchor (arrow at the bottom) only when it doesn't fit below and there's more room above | centred |
| Arrow | 14 × 14 rotated square, same fill, the border on its two outer sides, its centre on the anchor's centre | none |
| Behind | nothing: the screen stays readable; an outside tap or Escape closes it | `scrim`; tapping it closes the card |
| Header | title 18/900, no handle, no ✕ | title 24/900; a 44 soft ✕ on the right of the title row in place of the handle |
| Anchor | the button that opened it (`anchorRef`, else `returnFocusRef`) shows honey (`expanded`) while open. No anchor: it opens as a card | — |
| Keyboard (iPad) | keeps clear of it | moves up above it; the body scrolls if it must |

Unsaved changes (`dirty`) keep an outside or scrim tap from closing either. Swiping is the bottom sheet's only.

Menus today: cooking mode's settings, a grocery item's ⋮ menu (and its Move to… and Store size), grocery settings. Every other sheet is a flow. Confirmations stay `Dialog`.

## Specs

| Part | Spec |
| --- | --- |
| Scrim | `scrim` over the whole screen; tapping it closes the sheet (unless there are unsaved changes) |
| Sheet | surface-page, top radius 32, padding 12 20 28, gap 16; hugs content up to 92% of the screen height |
| Handle | 44 × 5, radius 3, line-handle, centred |
| Header | title 24/900; optional lead 15/600 muted, under the title and its button; optional close IconButton `--soft` (`closeButton`) or a "Clear all" / "Edit" link on the right, vertically centred on the title (spec 058); optional leading Avatar 48 before the title, centred on it (OC-CalBusy, spec 043), the ✕ then at the top right, level with the leading (2026-12-18); or a hero above it (IconTile `xl`), with the title and lead centred under it (OC-NotifAsk, spec 046); or `titleSize: display`: title 28/900 −0.5 (`display-lg`) and lead 16/600 muted, 8 apart, with an optional `eyebrow` (a Tag) above the title, all left-aligned (OC-FoundersInvite, spec 080) |
| Body | scrolls if it overflows; sections start with 15–16/900 headings ("1. Which ingredient?") |
| Footer | fixed: one full-width ink button, or soft Cancel (≈110) + ink primary |
| Floating | optional round button (IconButton `fab`) over the bottom-right, 20 from the side and 34 from the bottom; the body keeps 72 px clear under it (the month's day sheet, spec 037) |

## Rules

- One task per sheet. The primary button states the result: "Show 12 recipes", "Apply to recipe", "Add 3 items".
- Swipe down closes. Focus moves to the title on open.
- A sheet whose field takes focus on open (`fieldFocus`, the add sheet's title so the keyboard opens at once) doesn't move focus to its title.
- On the iPhone the sheet rises above the keyboard (KeyboardAvoidingView), so the field being typed in stays in view (spec 030).
- `returnFocusRef`: the button that opened it gets focus back on close (spec 030 FR-003). Keep the sheet mounted with `visible` for this to work.
- `titleSwitch`: a pill SegmentedControl in place of the title, between related sheets that keep one sheet open (the calendar's "New event · New reminder"). `title` still names the dialog.
- While a page shows in the sheet's place, the dialog takes the page's title as its name for screen readers (spec 114).
- **Sheet to sheet**: an option in a sheet that opens another sheet (a list's ⋮ › Share or List settings, a grocery item's Move to… and Store size, cooking mode's options › Scale by an ingredient or the converter, the recipe's options popover) doesn't close the sheet and raise a new one. The sheet stays, with its dim: its content changes and its height glides to the new content's (250 ms, ease-out; none with Reduce Motion), its top edge going up for a taller page and down for a shorter one. A page that loads before showing (cooking mode's Scale and converter read the recipe's choices first) holds the edge still until it shows, then glides once. The new content has a 44 soft back button (`back` icon, "Back") before its title, which shows the first content again as it was. Give the first sheet `page={{ key, node, back }}`: `node` holds the second sheet's own `BottomSheet`, which then draws inside the first (header with Back, body, footer) instead of in a Modal of its own; its `onClose` closes everything, and its `dirty` holds the scrim, a swipe and Escape. It must be one sheet: on the iPhone each Modal is a native screen, and iOS can't show one while another is going (two Modals swapping looked like close and reopen, and Back left the first unable to open again). From 600 the card or popover shows the page the same way. A sheet or Dialog opened from the page is a Modal over it, as usual.
- `onDismissed`: called once the sheet has gone from the screen after closing (the iPhone's `onDismiss`; at once elsewhere). Open a screen or another Modal from a closing sheet there, not at the same time.
- `dismissOverlays()` (from `@cocon/ui`) closes every open sheet through its `onClose`, even with unsaved changes: for a screen that must show over everything (spec 095: the paywall after a refused save).
