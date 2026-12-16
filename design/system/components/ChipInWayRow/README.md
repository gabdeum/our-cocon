# ChipInWayRow

One way guests can chip in on a gift list (spec 107, `OC-GiftChipInWays`): the app, and the username, link or number guests use.

## Specs

| Part | Spec |
| --- | --- |
| Card | white, radius 22, padding 12 16 14, gap 8 |
| Header | `ChipInAppBadge` (36, radius 11, the app's tone, its initial 15/900), app name 17/900, remove (`trash`, 44 target, ink-muted) |
| Field | `TextField` size `sm` on a card (cream input): the label ("PayPal.Me name"), placeholder, one-line hint, warning when the value doesn't check out |

App tones (member palette, never decoration): PayPal and Venmo `sky`, Revolut and Zelle `lilac`, Lydia and Bizum `mint`, Wero `peach`, Mercado Pago `honey`, Another app `soft`.

`ChipInAppBadge` also leads each app's row in the "Add a way to chip in" picker.

## Rules

- App names aren't translated; the field's label, placeholder and hint are.
- Remove is labelled "Remove {app}".
- The value saves when the field is left, once it checks out (`chipInValue` in `packages/schemas/gifts.ts`).
