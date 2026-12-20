# WatchedButton

The round eye on a Movies & series row (spec 109, `design/ui/OC-Lists.md` › Movies). A tap logs a watch for today with the whole family; it is never shown as ticked, because a title can be watched again and again. The title page's "Watched it today" button does the same thing in words.

## Specs

| State | Look |
| --- | --- |
| Ready | 44 circle, `surface-card`, 2 px `olive` ring, `olive-deep` eye (22) |
| Pressed | `honey` fill and ring for a moment (600 ms), `ink` eye: the tap landed |
| Done today (or offline) | `surface-soft`, `line` ring, `ink-muted` eye, 50% opacity; `aria-disabled`, a tap does nothing |

The eye is the `view-only` icon. Outline like `IconButton --outline`, at the row's 44.

## Rules

- Its `aria-label` names the title: "Mark Dune: Part Two as watched today"; once done, "Already marked watched today".
- The row shows what happened beside it ("Watched today · 4×"), not the button: one watch per title per day for the family (spec 109 FR-004).
- Only on movie rows. Shared pages are view only and show no eye.
