# AppTile

A part of the app in the Menu's Apps directory.

Reference: `design/screens/OC-Menu.dc.html` (inline styles are the exact values; build with tokens).

## Specs

| Part | Spec |
| --- | --- |
| Tile | `<a>`, min 118 tall, white, radius 22, padding 14 12, column, gap 10 |
| Icon | 44 square, radius 14, `surface-soft`, 24 px ink icon (same icon as the tab) |
| Text | name 16/900; detail 13/700 ink-muted, live ("3 today", "48 recipes", "7 to buy") |
| Small (`size="sm"`, spec 101) | the Menu pane's To-dos and Timers: min 64, radius 18, padding 10, gap 4, a bare 20 px ink icon, name 14/900, detail 13/700 ink-muted; 2 columns, gap 8 |
| Grid | As many equal columns as fit tiles at least 170 wide, never under 2 (2 on the phone, 4 at 820, 5 at 1180), gap 10; wraps to new rows, a short last row keeping its empty slots |

## Rules

- The accessible name is the name plus the detail ("Calendar, 3 today").
- The list of apps is data; adding an app is one entry.

## States

- Pressed: darkens like the other white rows (`surface-soft` in the bundle). Focused: 3 px olive outline, offset 2.
- The detail is live; while it loads, the tile shows its name and no detail.

The Timers tile uses the design system's `timer` icon (OC-Menu draws a stopwatch variant of it).
