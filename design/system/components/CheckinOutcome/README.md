# CheckinOutcome

The end of a family check-in (spec 082): thanks after Send, or "This check-in has closed" from an old link.

Reference: `design/screens/OC-CheckinDone.dc.html` (inline styles are the exact values; build with tokens). Behaviour: `design/ui/feedback-surveys-ui.md` › Done screen.

## Specs

| Part | Spec |
| --- | --- |
| Column | centred, 18 apart, below the screen's top (the done screen's 120 with the safe area) |
| Disc | 96 round: `done` sage with a 44 check in olive-deep (named "Done"); `closed` surface-soft with a 44 speech bubble |
| Title | `display-lg` 28/900, centred |
| Line | `body-lg` 17/600 ink-muted, max 310 wide, centred; without a title it's the heading, 17/700 ink |
| Reward card | `honey`, radius 22, padding 16, 12 above, gap 14: gift icon 24 in a 48 `surface-page` disc, "+1 month free" 17/900, then the date line 15/700 once there is one |
| Footnote | `caption` 13/600 ink-muted: "Next check-in in about 2 weeks." |

## Rules

- "Back to home" (ink, 58) is the screen's footer (FormScreen `footer`), pinned at the bottom.
- The reward card's date line waits for the entitlements spec (082 FR-013, Q10).
