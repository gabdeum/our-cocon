# RemovablePill

A chosen item in a short, ordered list that can be taken out one by one, and the dashed pill that adds another. Added for spec 083 (OC-AdminCheckins › "Ask these next"): no existing pill had a remove button.

## Specs

| Variant | Height | Fill / text | Use |
| --- | --- | --- | --- |
| removable (`RemovablePill`) | 44 (`control-md`) | olive / on-olive 15/800; padding 0 6 0 16, gap 4; a 36 × 36 round × button (`close` icon 18, on-olive) at the end | One chosen item: "Cooking mode · used a lot" |
| add (`AddPill`) | 44 | transparent, 2 px dashed `line-dashed` border / ink 15/800; padding 0 16 | "+ Add questions", last in the row; opens a picker |

In a `PillRow` (gap 8, wraps).

## States

The × darkens to `olive-pressed` when pressed; AddPill gets `surface-soft` when pressed. Focus: 3 px olive outline on the × and on AddPill.

## Accessibility

- The × is a button named by `removeLabel`, which says what it removes: "Remove Cooking mode, used a lot". Its hit area reaches 44 with `hitSlop`.
- The pill's text is read as is; the pill itself isn't a control.

## Rules

- Olive like a selected `Choice`: these are choices already made. Don't use it for filters (honey `Pill`).
- Order matters: new items go at the end, before AddPill.
