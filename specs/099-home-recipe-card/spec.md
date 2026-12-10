# 099 — Home: recipe card (latest, tonight, cooking)

**Status**: Ready · **Depends on**: 096, 028 FR-005 (latest-recipe hero), 012 (cooking mode), 051 (cooking sessions, `cook_sessions`, live), 010–011 and 062 (timers)

Sources: `design/screens/OC-HomeRecipeCard.dc.html` (prop `variant`: latest, tonight, cooking, cooking2; prop `cardWidth`), `OC-HomeRecipeStates.dc.html` (all states).

## Functional requirements
- **FR-001 Shape**: compact card (≥ 96 px tall), 80 px square photo on the left (recipe's cover; cream placeholder with the book icon if none), label chip, title, one info line.
- **FR-002 Latest (default)**: peach `#F5D9A8` (same as the "to buy" tile). Chip "Latest recipe". Info "Added by {name} · {relative date}". No servings, no items to buy. Opens the recipe.
- **FR-003 Tonight**: shown instead of Latest when a recipe is scheduled for today's dinner. Chip "Tonight" (ink chip, moon icon). Info "Start at {time} · ready by {time}". **Recipe scheduling doesn't exist yet**: build the state behind a flag, off until scheduling ships.
- **FR-004 Cooking**: for each active cooking session. Ink card `#2A2414`, honey chip "Cooking · step {n}", info = running timer "Timer: {mm:ss} left" (honey) or "{name} · started {relative}". Tap = resume cooking at the current step. ⋮ swaps the card content for three buttons: Resume · Done · Stop (Stop in red text); ✕ closes. Done ends the session as cooked; Stop ends it without marking cooked (asks "Stop cooking {title}?").
- **FR-005 Placement**: when at least one recipe is cooking, the cooking card(s) sit right under the quick buttons and the Latest/Tonight card is hidden. Two or more: horizontal carousel, cards 300 px wide, snap to start, next card peeking.

## Success criteria
- **SC-001** Starting cooking mode on one device shows the cooking card on Home on the other family devices within a few seconds (live sync).
- **SC-002** The timer on the card matches the cooking screen's timer to the second.

## Tracking (PostHog)
| Event | Properties |
| --- | --- |
| `home_recipe_card_tapped` | state (latest, tonight, cooking) |
| `home_cooking_action` | action (resume, done, stop) |

## Needs your attention
- "Stop" asks for confirmation; "Done" doesn't. Say if you want it the other way.

## Changelog
- 2026-12-09: Ready.
