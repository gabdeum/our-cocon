# 100 — Home: Latest activity, simplified

**Status**: Ready · **Depends on**: 096, 026 (AI activity and undo)

Source: the "Latest activity" section of `design/screens/OC-HomeV2.dc.html`.

## Functional requirements
- **FR-001 Header**: pulse icon (neutral `#EFE8D8` tile, distinct from the peach "to buy" tile) + "Latest activity". The All / AI only toggle is removed.
- **FR-002 Rows** look the same whether a person or an AI assistant made the change: member circle (26 px, initial). The detail line already says "via ChatGPT" etc. Undo / Restore stays on assistant actions.
- **FR-003** Rows use the same spacing as the plans and to-do rows (48 px, divider between rows). Last 3 items, footer "See all activity".

## Changelog
- 2026-12-09: Ready.
