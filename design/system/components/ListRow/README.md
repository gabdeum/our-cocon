# ListRow

A row inside a white list group: grocery items, picker items, settings links and ingredients.

## Specs

| Part | Spec |
| --- | --- |
| List group | surface-card, radius 22, overflow hidden; preceded by an `oc-overline` group label (13/900 uppercase ink-muted, 6 gap), optionally with a 12/700 ink-muted note on its right ("All ticked to start", OC-AddGroceries) |
| Row | min 60 tall, padding 10 14, gap 12, 1.5 px `line` divider (none on the last row) |
| Flush (`--flush`) | inside a card's padding: no side padding, min 52 tall (the recipe page's "…" panel) |
| Leading | checkbox or radio 26 × 26 (olive), optionally with a 40 photo after it (`photo`, Choose recipes, spec 114), an avatar 40, an IconTile with letters (an assistant, OC-Connect), a 36 px `surface-soft` IconTile with a 20 px ink icon (the Menu's settings rows, OC-Menu: those rows are 64 tall), a list's ListTypeIcon 40 (`kind: 'list'`, the Lists tab and Recently deleted, spec 105), or nothing |
| Title | 16/800 ink; done: line-through + `ink-faint`; dim (an unticked row in Add to groceries): `ink-muted`, no line-through, so it stays readable |
| Disabled | unchanged look, not pressable, `aria-disabled` (offline grocery rows keep their tick) |
| Sub-line | 13/600 ink-muted (source: "For Leek & bacon quiche", "Alex via ChatGPT"); warn 700 for merge notes ("Already on the list (100 ml) → will be 400 ml"); olive-deep 700 for a good status ("Connected · used 2 h ago", OC-Connect) |
| Title detail (groceries) | on the title line: ": {to buy}" in 16/800 ink, then " (need {amount})" in 15/600 ink-muted; both struck through when done: "Heavy cream: 1 pint carton (need 300 ml)" |
| Action (groceries) | a 44 × 44 icon button at the end of the row, vertically centred: `more-vertical` (vertical "…") 22 in ink-muted, pressed `surface-card-pressed` circle, 6 from the edge. It sits beside the row's tap target rather than inside it, so it never ticks the row; its screen-reader name says what it does ("Edit Heavy cream"). The divider runs under both |
| Compact (`compact`, spec 101) | the Menu pane from 960 (OC-MenuSplit): in a `ListGroup compact` (padding 6), rows min 50, padding 0 10, radius 14, no divider, a 32 `surface-soft` IconTile; a count at the end 13/800 ink-muted (`trailing.kind: 'count'`). `selected`: surface-soft fill, title 900, white icon tile, `aria-current="page"` |
| Trailing (other) | value 15/800 ink-muted (olive-deep when a setting is on: "Allowed"), a 13/700 status, or a chevron-right 18 (optionally after a status: "1 recipe ›", olive-deep when it's good news: "2 connected ›"); a 22 olive check on the chosen option (`trailing.kind: 'check'`, New list's kind), inside the row so the `selected` fill runs under it |
| Ingredient row (`oc-ingredient`) | no card; padding 12 0, divider `line`; amount column 104 wide 17/900; name 16/700; weight sub-line 13/600; optional Tag at the end |
| Compact ingredient row (`oc-ingredient--compact`) | the shared recipe page (OC-SharedView): padding 10 0, divider `line`; name 16/400 on the left (optional Tag after it), "{amount} · {weight}" 16/900 on the right |
| Event row (`EventListRow`, OC-CalAgenda) | a day's white card (`EventListGroup`: radius 22, padding 4 14 4 10) under an 18/900 heading ("Today · Sun, Oct 25"); rows min 64, padding 8 0, gap 12, 1.5 px `line` divider: 6 px stripe and 36 avatar in the member colors (as SlotBand's event row), title 17/800, sub-line 14/700 ink-muted ("14:30 · Gabriel takes James"), optional Tag `md` at the end: "Now" honey, "Surprise" sage, "Birthday" / "Day 1 of 3" soft. The row is a link to the event |
| Event row `sm` (`EventListRow size="sm"`, Home's CalCard) | min 50, padding 4 0, gap 10: 5 px stripe, 32 avatar (initials 14/900, 11 for two), title 16/800, sub-line 13/700 ink-muted, "Now" Tag `md`. A reminder due today (`bell`) puts a 16 px olive bell before the title |
| Reminder in the calendar (`ReminderListRow`, OC-CalAgendaReminders, spec 058) | in the same day card as events, min 64, padding 6 0, gap 12, same divider: a 26 px tick box (radius 8, 2.5 px `line-dashed` border on surface-card; done = olive with a white check) in a 44 × 44 target where an event has its stripe and avatar, so the two never look alike; title 17/800 (done: struck, ink-muted), sub-line 14/700 ink-muted ("15:00 · Gabriel", "Gabriel · was due Mon", "Done just now"); late badge warn-soft pill, padding 5 10, 13/900 `warn` ("2d late"), or in its place a surface-soft "Snoozed" pill (13/900 ink-muted) on a snoozed one, drawn on the day it's back. The box is a `checkbox` ("Mark done: {title}"); a later repeat's box is half opacity, named "Not yet: {title}", and answers a press with why (the web can't mark a pressable box `aria-disabled`); offline it isn't pressable. Title and sub-line are one button opening the reminder drawer |
| Week rows (`WeekEventGroup`, Home's CalCard "This week") | One group per day: day 13/900 ink-muted, 40 wide ("Tue"), once at the top of the group; rows min 44, gap 10, no lines inside a day, a 1.5 px `line` divider between days; 5 × 26 stripe in the member colors; one line with an ellipsis, title 15/800 then " · {when} · {who}" 15/700 ink-muted ("Morning run · 06:30 · Gabriel"). Each row is a link to the event |
| Icon row (`IconRow`, OC-CalEvent, spec 042) | facts about an event in a `ListGroup inset` card (padding 4 16): olive icon 22, gap 12, title 16/800, optional sub-line 14/700 ink-muted, optional olive links at the end, 16 apart ("Copy", "Open in Maps"); a place wraps up to 3 lines, then ends with "…" (`titleLines`); min 56 tall, 60 with a sub-line or links; 1.5 px `line` divider. Not pressable; only its links are |
| Compact icon row (`IconRow compact`, spec 050 FR-006) | min 52, one line (a place wraps up to 3 lines, then "…", the pills centred beside it): title 15/800 then " · " and the sub-line 15/700 ink-muted ("1 hour before · reminds Gabriel · 08:00"); the member dots (MemberStack) can stand in for the icon, an olive icon can end the row (car on the who row), and the links become soft pills 36 tall, padding 0 12, 14/800, 8 apart. An action with an icon is a soft round 44 IconButton instead, in both rows, 8 apart: the place's copy and directions, read as "Copy {place}" and "Open {place} in Google Maps" |

| Search hits (`hits`, spec 105 FR-005) | under the sub-line, up to two matched lines 13/600 ink-muted, one line each with "…", the matched words in a honey mark (radius 6, padding 0 3, ink 800); then "+N more in this list" 13/600 ink-faint |

`option`: the row is one choice of a radio group (role `radio`, checked when its trailing is the `check`): "Show recipes from", spec 114. With `trailing.kind: 'radio'` every row shows its 26 radio at the end: "Who can see it" in the share sheet, spec 115.

## Skeleton (`ListRowSkeleton`)

Rows on their way (Patterns.md › Loading): a surface-card group, radius xl, of `count` rows 60 tall with the ListRow divider, each a 26 tick box and a name bar (14 tall, 60 % then 40 % wide) in surface-soft. No spinner; hidden from screen readers (what's loading says so). Used under a grocery recipe card being added.

## Rules

- The whole row is the tap target (label wraps the checkbox).
- Ticking a grocery row updates it for everyone at once; it stays in place, struck through, until the list is cleared.
- A grocery row's menu (Edit, Move to…, Remove) opens from its vertical "…" button, and also on long-press, a swipe to the left (the row follows the finger, then springs back), right-click, or the keyboard's menu key (Shift+F10). Its choices are also the row's screen-reader actions.

## Home v2 (spec 096)

`EventListRow size="home"`: Today's plans. No stripe, a 26 member circle (initial 13/900, "All" 10/900), min 48, padding 2 0, title 16/800 and detail 13/700 `ink-muted` on one line each ("…"), the "Now" tag never cut.
