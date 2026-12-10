# 101 — "Plans" and "To-dos" naming, and long-text rules

**Status**: Ready · **Depends on**: 076–077 (languages and translation layer)

## Functional requirements
- **FR-001 Naming (user-facing text only)**: "Events" → "Plans", "Reminders" (the to-do kind) → "To-dos", across Home, the calendar, the Reminders screen, notifications, settings and assistant replies. Code, tables, routes and analytics names stay as they are. "Event reminders" (notifications before a plan) become "Plan reminders".
- **FR-002 Long text** (the app will be translated; French runs ~20–30 % longer). Every text element follows one of three rules:
  | Rule | Where |
  | --- | --- |
  | Wraps onto more lines | greeting, day sentence, empty-state lines, quick-button labels (drop under the number) |
  | One line, ends with "…" | card titles, row titles and detail lines, multi-day lines (detail cut before the name), "See all…", recipe chip / title / info, activity rows, Resume / Done / Stop |
  | Never shrinks or cuts | numbers, late badges, "Now", Undo, icons, chevrons |
  Implement as two shared text styles (`wrap`, `oneLine`) in `packages/ui`, not per screen.
- **FR-003** All new strings go through the app's translation layer (no hard-coded copy).

## Success criteria
- **SC-001** Home renders with a pseudo-locale that makes every string 40 % longer with no overlap or clipped icon (screenshot test).

## Needs your attention
- Earlier decision was "English only". This spec only prepares for other languages; say if you want French added now.

## Changelog
- 2026-12-09: Ready.
