# NoteText

A note's formatted text on the event page and in the reminder drawer (spec 073): bold, italic, links, bulleted, numbered and checklist items, headings as a bold line, tables. `NotesSection` puts it under its hairline.

Reference: `design/screens/OC-NoteMarkdown.dc.html` and `design/ui/note-formatting-ui.md` (inline styles are the exact values; build with tokens).

## Specs

| Part | Spec |
| --- | --- |
| NotesSection | full width, 1.5 px `line-strong` hairline on top, 14 below; `role="region"` labelled "Notes" |
| Blocks | 12 apart; a bold line gets 4 more above |
| Paragraph | 15/600 ink, line height 1.5, line breaks kept |
| Bold · italic | weight 900 · Nunito italic of the same weight |
| Link | olive 15/800, underlined, `role="link"`; the caller opens it |
| Bulleted item | 7 px `member-honey-edge` dot, 8 from the top, 10 before the text (15/600, 1.45); items 8 apart |
| Numbered item | 22 px `surface-soft` disc, number 12/900; 10 before the text; items 8 apart |
| Checklist item | row padded 6 above and below, gap 12, the box beside the first line (text 1.5 above and below its lines, so one line is the box's 24): rows sit 12 apart whether their text wraps or not, a one-line row 36 tall; the run takes back the first and last row's 6 (2026-12-17; was a min 44 row, which ran wrapped rows together); box 24, radius 7: off 2.5 px `line-dashed` on `surface-card`, on olive with a white ✓; text 15/700 at 1.4, done = strike-through + `ink-soft`; `role="checkbox"` with its state; the whole row is the tap target when the caller passes `onToggleCheck`, named by its text |
| Lists | `role="list"` / `listitem` (a checklist item is a list item holding its checkbox); dots and numbers hidden from screen readers |
| Table | 1.5 px `line-strong` border and lines, radius 12; header on `surface-soft`, 15/900; cells 15/600 at 1.4, padding 8 × 12, aligned per column; column width = longest cell (64–240, text wraps past it); sideways `ScrollView` when wider than the note; `role="table"`, `row`, `columnheader`, `cell` |

## Rules

- It takes parsed blocks (the app's `lib/notes.ts`), never markdown or HTML: native `Text` and `View` only.
- Numbers come from the item's position, not from what was typed.
- Anything the parser doesn't know (code, quotes, pipe lines without a separator) arrives as a plain paragraph and shows as typed.
- The parser sends no table over 12 columns or 600 cells (it shows as typed).
- Column widths come from the cells' text length, not from measuring, so rows line up the same on iOS and the web.
- Checklist items tick through `onToggleCheck(line)` (spec 075): the caller rewrites that line of the note and saves it. Without it they only show. `checksDisabled` keeps them as they are (offline). `onLongPress` is passed to each row, since the row takes the touch from whatever holds the note (a classic list opens its editor).
- It replaces `ChecklistRow` (the event's old "Bring" list, retired by spec 075).
- The handoff's `#EADDB8` hairline, `#C99A1E` dot and `#6B5F43` ticked text are drawn with the closest tokens (`line-strong`, `member-honey-edge`, `ink-soft`).
