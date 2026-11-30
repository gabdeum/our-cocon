# CodeInput

One box per digit of a short code, such as an invite code (spec 084, spec 086).

Reference: `design/screens/OC-Onboarding-JoinCode.dc.html` (inline styles are the exact values; build with tokens). Needed because no field takes a code digit by digit: `TextField` is one line, and `TokenEditor` edits words.

## Specs

| Part | Spec |
| --- | --- |
| Label | 16/800 ink, above the boxes |
| Boxes | 6 in a row, equal width, gap 8; 58 tall (64 on expanded screens), radius 16, 2 px border, `surface-card`; digit 24/900 ink, tabular, centred |
| Border | empty `line-strong`; focused or filled `olive` |
| Hint | under the boxes, 13/600 ink-muted ("Pasting the whole link works too.") |
| Warning | every box `warn-border` on `warn-soft`, digits `warn`; the message under the boxes with the warning icon (as `TextField`), in place of the hint |

## Variants and states

Default, focused, filled, warning, and `tall` (expanded layout).

## Rules

- Typing a digit moves to the next box; Backspace on an empty box goes back one.
- Pasting into any box fills them all. A pasted link goes to the screen first (`onPaste`), which may take the token from it.
- Each box has a screen-reader name ("Digit 1"), and the group is labelled by the label. The first box offers the phone's one-time-code autofill.
- No submit button: the screen looks the code up once the last digit is in (spec 084).
