# AmountPills

How much a guest chips in on a gift (spec 108, `OC-GiftGive` › Chip in): the title with the amount picked beside it, the share pills, and with **Other** a field and a $ / % switch.

## Specs

| Part | Spec |
| --- | --- |
| Header | title 15/800 left; amount 28/900 tabular and its detail ("25% of $129", "all that's left") 14/800 ink-muted, right, baseline aligned, wraps under the title when narrow |
| Pills | `Choice` pills in a `PillRow`: 25% · 50% · Full (or "All that's left" once someone chipped in) · Other |
| Other | a `TextField` (label hidden, decimal keyboard) and a `SegmentedControl` "$ / %" beside it; the % side only when the gift has a price |

## Rules

- The amount line is `aria-live="polite"`: picking a pill reads the new amount.
- The caller works the amounts out (`chipInChoices`, `chipInOther` in `packages/schemas/gifts.ts`): whole units, never past what's left.
- The pills are a group labelled "How much".
