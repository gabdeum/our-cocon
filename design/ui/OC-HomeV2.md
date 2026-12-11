# OC-HomeV2 — Home v2

Spec 096. Sources in `design/screens/`:

| Source | What it is | What's new |
| --- | --- | --- |
| `OC-HomeV2.dc.html` | Home, normal day (prop `variant`: default, busy, empty) | Everything between the header and the tab bar. Header (logo, family avatars) and tab bar are placeholders: keep the app's. |
| `OC-HomeV2Busy.dc.html` | Home, busy day (2 trips, a birthday, school holidays, a recipe cooking) | Wrapper for the state. |
| `OC-HomeV2Empty.dc.html` | Home, nothing today (shows "Tonight" recipe) | Wrapper for the state. |
| `OC-HomePlansCard.dc.html` | Today's plans card | All of it. |
| `OC-HomeTodosCard.dc.html` | My to-dos card | All of it. |
| `OC-HomeRecipeCard.dc.html` | Recipe card | All of it. |
| `OC-HomeRecipeStates.dc.html` | Every recipe card state, incl. the cooking carousel | Reference board. |

Tokens: Honey & Olive, Nunito. Card = white, radius 26, padding 14 16 2, width 350.

## Greeting block
Date 15/700 olive · "Hi Gabriel" 32/900 (wraps) · day sentence 16/700 `#5A503A` (wraps).

## Quick buttons
3-column grid, gap 10. Tile radius 22, padding 12, min-height 82; icon 22 px; then number 26/900 + label 14/800 on one baseline (label wraps under the number if too long). Colours: Plans `#FFCF5C`, To-dos `#D9E3A8`, To buy `#F5D9A8`.

## Card header (all cards)
Icon tile 36 × 36, radius 12 (Plans `#FFCF5C`, To-dos `#D9E3A8`, Activity `#EFE8D8`), icon 20 px ink; gap 10; title 20/900, one line. Header padding-bottom 8.

## Rows (plans, to-dos, activity)
Min-height 48, padding 2 0, divider `#F2E6C4` 1.5 px between rows.
- Plans: member circle 26 px (initial 13/900, "All" 10/900) · 10 px · title 16/800 + detail 13/700 `#5A503A` · "Now" badge 12/900 honey.
- To-dos: tick box 24 (radius 8, border 2.5 `#CDBF95`; done = olive fill) in a 40 × 40 target · 6 px · title + detail · late badge 12/900 `#FFE3C2`/`#8A4B00`.
- Activity: circle 26 px · title 15/800 + detail 13/600 · Undo 15/800 olive.
Footer row: border-top, min-height 48, "See all …" 15/800 + chevron.

## Multi-day block (Today's plans)
`#FFF0C9`, radius 12, padding 8 10, margin-bottom 6; type lines 6 px apart, items within a type 4 px apart. Icon 16 px `#6B4E1E` (plane, candle, calendar). Item: name 14/800 + detail 14/700 `#5A503A`, one line.

## Recipe card
Radius 24, padding 8, gap 12; photo 80 × 80 radius 18. Chip 22 px tall, 12/900. Title 17/900. Info 13/700.
| State | Card | Chip | Info colour |
| --- | --- | --- | --- |
| Latest | `#F5D9A8` / ink text | white "Latest recipe" + book | `#6B4E1E` |
| Tonight | `#F5D9A8` | ink "Tonight" + moon | `#6B4E1E` |
| Cooking | `#2A2414` / `#FFF8E3` text, photo bg `#4A4030` | honey "Cooking · step 3" + pot | timer honey, else `#E6DFC9` |
Cooking ⋮ (36 × 44, cream) → card shows title + three equal buttons 44 px: Resume (honey), Done (`#4A4030`), Stop (`#4A4030`, text `#FFB79E`); ⋮ becomes ✕. Carousel: cards 300 px, gap 8, bleed to screen edges, snap start, no scrollbar.

## Copy
"Today's plans", "My to-dos", "Latest activity", "See all {n} plans today", "See all {n} to-dos", "See all activity", "Nothing planned today.", "Next up: {title}, {day} {time}.", "Nothing to do today.", "Next one: {title}, {day}.", "Latest recipe", "Tonight", "Cooking · step {n}", "Added by {name} · {relative}", "Timer: {mm:ss} left", "Resume", "Done", "Stop".

## Long text
See 096 FR-016 (wrap vs "…" per element).

## Not drawn (written at build, spec 096)
- **Quick button labels** are singular at 1: "1 plan", "1 to-do".
- **Day sentence:** someone away on a trip with no place: "Big day: Eva is away." A birthday's person is its plan's one member ("Grandma’s birthday"), else the plan's title. "Busy" from 6 plans + to-dos, counting only one-day plans that are mine or Everyone's, and my to-dos; "First up" is the next of those. "Someone away" is a Travel plan over several days that isn't for Everyone.
- **Birthdays** show without "{age} today": no birth year is stored yet (032-later).
- **Recipe card:** "Added by {name} · 1 day ago" (the app's relative time); "Added 2 days ago" when who added it has left. On a phone that isn't running the timer: "{name} · started 5 min ago".
- **Stop dialog:** title "Stop cooking {title}?", body "It won’t count as cooked.", buttons "Stop" and "Keep cooking". Done doesn't ask (it has the Undo toast).
- **No recipes yet:** spec 028's "What's for dinner?" card stays in the recipe card's place.
- **"Invite your family"** (a family of one) stays, last.
- **Screen-reader names:** quick buttons "{n} {label}"; rows "{title}, {time} · {who}"; recipe card "Open {title}" / "Resume {title}"; ⋮ "More options for {title}", ✕ "Close options for {title}"; Done "Done cooking {title}", Stop "Stop cooking {title}".

## Wide screens (from 600; spec 068's tiers)
Date, greeting, day sentence and the quick buttons run across the top (from 960 the date, greeting and sentence sit in the pinned row beside the family, as before). Below, two columns (1.1 / 1): left Today's plans then My to-dos; right the cooking card(s) or the recipe card, Latest activity, then the invite card. Gaps 18 (14 from 960). The cooking carousel stays inside its column.
