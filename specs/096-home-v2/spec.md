# 096 — Home v2

**Status**: Built · **Depends on**: 026 (AI activity + undo), 028 (Home, incl. its calendar card: `design/ui/CalCard.md`; birthdays: FR-004), 033–035 + 043 (members, calendar engine, events, privacy; birthdays: 035 FR-006), 040 (agenda), 041 (event Type: Travel, Birthday), 051 (cooking sessions, `cook_sessions`), 056–057 (Reminders data and screens: `reminders_home`, drawer), 012 (cooking mode), 010–011 + 062 (timers), 020 (grocery list), 068 (Home on larger screens), 076–077 (languages)

Screens: `design/screens/OC-HomeV2.dc.html` (+ `OC-HomeV2Busy`, `OC-HomeV2Empty`), the cards on their own (`OC-HomePlansCard`, `OC-HomeTodosCard`, `OC-HomeRecipeCard`, `OC-HomeRecipeStates`). UI spec: `design/ui/OC-HomeV2.md` (binding sizes, colours, copy). Header and tab bar in the sources are placeholders: keep the app's.

## Functional requirements

### Layout
- **FR-001 Order**: header (unchanged) · date · "Hi {first name}" · day sentence · quick buttons · cooking card(s) when something is cooking · Today's plans · My to-dos · recipe card when nothing is cooking · Latest activity.
- **FR-002 Card header** on every card: 36 px icon tile + title, nothing else. Removed from Home: the calendar card's Today/This week toggle and "+", the old Reminders card (its "+", Mine/Everyone's toggle, snoozed count, person dots, ⋮), the two count tiles (to buy, family recipes), the activity All/AI toggle.

### Day sentence and quick buttons
- **FR-003 Day sentence**: no plans and no to-dos → "Nothing planned today. Enjoy the quiet." Else start with "Big day: it's {name}'s birthday and {member} is in {place}." (parts that exist) when there's a birthday or someone away, otherwise "Busy day ahead." (plans + to-dos ≥ 6) or "A calm day.". The count and "First up" use only one-day plans that are mine or Everyone's, and my to-dos. Then "First up: {next timed plan} at {time}." if one is still ahead, else "First up: {top to-do}.", else nothing.
- **FR-004 Quick buttons** (3 tiles, number + label on one line): **Plans** = everyone's plans today, not counting multi-day plans or birthdays → agenda at today. **To-dos** = my open to-dos due today or overdue, not snoozed → Reminders screen on "Mine". **To buy** = unticked grocery items → grocery list. Live counts; zero shows "0".

### Today's plans
- **FR-005 Multi-day block** (beige, only when not empty): one line per type with its icon, items stacked: trips (plane) "{title} · day {n} of {m} · {who}"; birthdays today (candle) "{name}'s birthday · {age} today" (age only if known); other multi-day (calendar) "{title} · until {date} · {who}". "{who}" names members only: left out for Everyone or Others. Order: trips, birthdays, other.
- **FR-006 Rows**: everyone's plans today (private/surprise rules apply), minus FR-005 items, by start. Member circle (initial) · title · "{time or slot} · {who}" · "Now" while happening. Top 3, then "See all {n} plans today" (more than 3) or "See all plans" → agenda.
- **FR-007 Empty**: "Nothing planned today." + "Next up: {title}, {day} {time or slot}." (next plan within 14 days, else omit).

### My to-dos
- **FR-008** To-dos assigned to me or Everyone, open, not snoozed, overdue first then today by time. Row: tick box · title · detail · late badge. No person circle, no ⋮. Tick = done (struck through until Home is left); tap row = reminder drawer. Top 3, then "See all {n} to-dos" or "See all to-dos" → Reminders on "Mine".
- **FR-009 Empty**: "Nothing to do today." + "Next one: {title}, {day}." (omit if none).

### Recipe card
- **FR-010 Shape**: compact (≥ 96 px), 80 px square photo left, chip, title, one info line. Peach `#F5D9A8`, same as the To buy tile. No servings, no items to buy.
- **FR-011 Latest** (default): chip "Latest recipe", info "Added by {name} · {relative date}".
- **FR-012 Tonight**: replaces Latest when a recipe is scheduled for tonight. Chip "Tonight", info "Start at {time} · ready by {time}". Recipe scheduling doesn't exist yet: build behind a flag, off.
- **FR-013 Cooking**: one card per active cooking session, ink `#2A2414`, chip "Cooking · step {n}", info = running timer "Timer: {mm:ss} left" or "{name} · started {relative}". Tap = resume. ⋮ swaps the content for Resume · Done · Stop (Stop asks "Stop cooking {title}?"); ✕ closes. Placed under the quick buttons; Latest/Tonight hidden. Two or more: horizontal carousel, 300 px cards, snap, next one peeking.

### Latest activity
- **FR-014** Pulse icon (neutral tile `#EFE8D8`) + "Latest activity". Assistant actions look like any other row (member circle); "via ChatGPT" in the detail and Undo/Restore stay. Rows spaced like plans/to-dos, last 3, "See all activity".

### Naming and long text
- **FR-015 Naming** (user-facing text only, app-wide): "Events" → "Plans", "Reminders" (to-dos) → "To-dos", "Event reminders" → "Plan reminders". Code, tables, routes and analytics names unchanged.
- **FR-016 Long text** (the app will be translated; French runs longer), two shared text styles in `packages/ui`:
  - wraps: greeting, day sentence, empty-state lines, quick-button labels (drop under the number);
  - one line with "…": card titles, row titles and details, multi-day lines (detail cut before the name), "See all…", recipe chip/title/info, activity rows, Resume/Done/Stop;
  - never shrink or cut: numbers, badges, "Now", Undo, icons, chevrons.
  All new strings go through the translation layer.

## Success criteria
- **SC-001** Unit tests for the day sentence: empty, calm, busy, birthday, trip, birthday + trip, no timed plan left.
- **SC-002** A surprise plan never shows to the person it's hidden from; a to-do for Eva never shows in Gabriel's card, one for Everyone does.
- **SC-003** Starting cooking on one phone shows the cooking card on the others within seconds, timer matching to the second.
- **SC-004** Home renders with a pseudo-locale 40 % longer with no overlap or clipped icon (screenshot test).

## Tracking (PostHog)
| Event | Properties |
| --- | --- |
| `home_quick_button_tapped` | target (plans, todos, groceries), count |
| `home_see_all_tapped` | card (plans, todos, activity), count |
| `home_recipe_card_tapped` | state (latest, tonight, cooking) |
| `home_cooking_action` | action (resume, done, stop) |
| `reminder_completed` | source = home (existing) |
| `homepage_calendar_event_tapped` | section (today, multi_day): a plan opened from Today's plans (028's event, its `card_state` dropped) |

Retired with the old Home (nothing fires them): `home_hero_opened`, `home_tile_tapped`, `homepage_calendar_toggled`, `homepage_calendar_add_tapped`, `homepage_calendar_day_picked`, `homepage_activity_filter_changed`.

## Needs your attention
- "Busy day" from 6 plans + to-dos; counts my to-dos but everyone's plans.
- "Tonight" ships behind a flag until recipe scheduling exists.
- French and Spanish already ship (spec 076), so FR-015 and FR-016 apply to all three languages. French words chosen at build: « Au programme aujourd’hui » and « Mes choses à faire » on Home, « activité » for one plan and « tâche à faire » for one to-do elsewhere; Spanish « Planes » and « Pendientes ». Say if you want other words.

## Changelog
- 2026-12-10: Ready. One spec for all of Home v2 (replaces the six-part draft).
- 2026-12-10: Built. Home is OC-HomeV2's order: brand row, date, greeting and day sentence (`daySentence`), three `QuickButton`s (Plans → agenda at today, To-dos → `/reminders?mine=1`, To buy → Groceries), the cooking card(s), Today's plans (`layoutTodaysPlans`: `MultiDayBlock` for trips, birthdays and other multi-day plans, then the top 3 rows through `viewFor`, "Next up" within 14 days), My to-dos (`reminders_home` gains `p_mine` and `total`, migration `home_v2_reminders_mine`), the compact `HomeRecipeCard` (latest, tonight behind `HOME_TONIGHT` off, cooking with ⋮ → Resume · Done · Stop, Stop asks) and Latest activity (`ActivityRow compact`, 3 rows, no toggle). From 600: the top block across, then plans and to-dos | recipe, activity, invite. FR-015: "Plans" and "To-dos" across the app's strings in en, fr and es (not the website, legal pages or MCP text: 032-later L220, L221). FR-016: `Text` `fit` (`wrap`, `oneLine`, `fixed`); SC-004 is a render test with every Home string 40 % longer (L222). New in the design system: `HomeCard`, `QuickButton`, `MultiDayBlock`, `HomeRecipeCard`/`HomeCarousel`, `size="home"` rows, `ActivityRow compact`, `BrandHeader sentence`, tokens `ink-lift`, `danger-on-ink`, `stone`, icons candle, moon, pulse, todo. Removed from Home: the calendar card, the Reminders card, the two tiles, the hero and its chips, the All / AI only toggle (and their events). Deviations: the greeting stays time-of-day (028 FR-007); no birthday age (no birth year, L217); "Timer: … left" only on the phone running the timer (L219); a trip without a place reads "{member} is away"; the activity module reads "To-dos" (the screen's sample says "To do").
- 2026-12-11: After testing. The multi-day block names members only (no "· Everyone" or "· Others"). The day sentence's count and "First up" use one-day plans that are mine or Everyone's (someone else's plans no longer make a "Busy day ahead."); the Plans button still counts every plan today. Quick button numbers no longer cut off at the top on the iPhone (line height 32). Less space between the brand row and the date.
- 2026-12-24: Fixed an iPhone crash when a timer was paused or stopped while its recipe was being cooked: the cooking card's line stopped being tabular, and React Native fails when `fontVariant` goes from a value to `undefined`. `Text` now leaves it out.
