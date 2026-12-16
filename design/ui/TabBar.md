# TabBar — tab bar v2

Source `screens/TabBar.dc.html` · Specs 002, 036, 105

## Layout
Below 600: five destinations in this order: Home · Calendar · Recipes · Lists · Menu. From 600 (medium bar, and the rail from 960): six, Home · Calendar · Recipes · Groceries · Lists · Menu (spec 105). Icons: home, calendar, recipes, groceries, lists, menu (three equal bars). Accessible names = the labels.

Below 600 Groceries isn't in the bar: it opens from Lists (pinned first there), with a round "Back to Lists" button above its title, and **Lists stays the selected tab** while it's open. Its route is still `/groceries`, so Home's To buy, notifications and links reach it as before.

## Sizes
- Bar 68 tall, radius 34, ink, padding 8, gap 4.
- **Selected tab: fixed 132 px wide**, 16 px side padding, radius 26, honey fill, icon 24 + label 15/800, gap 6, no wrapping. It never grows or shrinks.
- Unselected tabs share the remaining width (min 44 px), icon only in `on-ink`.
- TimerPill above the bar while a timer runs: the link part (icon, name, clock, "+N") opens Timers; a 1.5 px `line` divider, then a ✕ (40 × 44, ink-muted) hides the pill until a timer starts or finishes (spec 011 FR-008).

## Behaviour
"Menu" opens `/menu` (spec 029: Apps and Settings). Calendar opens the member's default view (spec 029).
