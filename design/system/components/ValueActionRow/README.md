# ValueActionRow · DisclosureRow

Rows inside a card on the guest page's "Buy it" step (spec 108, `OC-GiftGive`).

## ValueActionRow

A label over a value, with one small action at the right: the delivery panel's name, address and phone with **Copy**, and the ways to chip in with **Open** / **Copy**.

| Part | Spec |
| --- | --- |
| Row | min height 60, padding 12 0 (the card pads 0 16), gap 10, a 1.5 line above when `divided` |
| Label | 13/800 ink-muted |
| Value | 16/800 ink, wraps, selectable |
| Action | compact `Button`: `olive` (Open), `soft` (Copy), `done` (honey with a check: "Copied") |

The action's screen reader label names the value ("Copy address").

## DisclosureRow

A row that shows or hides what's under it: "Delivery address" on the Buy it step.

| Part | Spec |
| --- | --- |
| Row | min height 56, gap 12 |
| Icon | 22, olive |
| Label | 16/800 ink |
| Chevron | 18 ink-faint, `chevron-down` closed, `chevron-up` open |

It's a button with `aria-expanded`.
