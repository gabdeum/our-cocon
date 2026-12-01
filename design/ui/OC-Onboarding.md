# OC-Onboarding — First-run flow (create or join a Cocon)

Sources `design/screens/OC-Onboarding-*.dc.html` (phone), `OC-Onboarding-Wide-*.dc.html` (≥ 960 px), `OC-Onboarding-Medium-JoinCode.dc.html` (600–959 px) · Routes `/onboarding/*` · Specs 084–089 · Design system: Our Cocon (tokens unchanged)

**Everything here is new.** There are no placeholders from other screens: no tab bar, no app header. The person/family data in the mockups (Gabriel, Marie, Léa, "The Martin Cocon", 24 recipes, code 482 917) is sample data.

## Shared frame (every step)
- Background `surface-page`, gutter 20, top padding 56 (below the safe area), bottom 28.
- Top bar: the Cocon mark (`Logo` 28) left, as on Welcome, then the progress bar (`flex 1`, segments 6 px tall, gap 6, pill radius; done `olive-muted`, current `olive`, upcoming `line-strong`); optional "Skip" text button (15/800 `olive`) on optional steps. The top bar stays fixed while the content scrolls, and each step already reached in the bar can be tapped to go back to it ("Go to step 2 of 6"; a joiner can't reopen the code step) (Gabriel, 2026-11-30).
- Overline "Step N of M" (13/900 uppercase `ink-muted`) where shown, title `display-lg` 28/900, lead `body` 16/600 `ink-muted`.
- Main button pinned at the bottom: 58 ink pill, label `label-lg` 17/900 white, with a "Back" button to its left where the step has one: the same 58 pill, `soft`, sized to its word. Secondary action under it: 44 text button 15/800 `olive`.
- Section gap 16–18. Cards `surface-card`, radius 22. Callouts radius 16, padding 14.

## Welcome (`OC-Onboarding-Welcome`)
Wordmark (the Cocon mark, `Logo` 28, + "Our Cocon" 18/900; the canvas draws a house) left; language pill right (44, `surface-soft`, globe icon, detected language), which opens Menu › Language's choices in the app's menu sheet (`BottomSheet kind="menu"`: a popover with an arrow pointing at the pill from 600, the bottom sheet below). Hero block 200 tall, radius 28, `surface-soft` with a honey and a sage circle and three overlapping 58 avatars. Title `display-xl` "Everything your family shares, in one cosy place." Lead "Plans, reminders, groceries, recipes and more: a Cocon is your family's shared space. Start one, or join the one your family already has." Buttons: ink "+ Create our Cocon", soft (`surface-soft`, ink text) "Join my family's Cocon" with a link icon. Footer "Already have an account? Sign in".

## About you (`OC-Onboarding-AboutYou`, create)
Title "What should your family call you?"; lead "Your name shows on lists, recipes and the calendar, so everyone knows who added what." Input "Your first name" (54, 2 px border, `olive` when focused) with hint "Filled in from your account. A nickname works too." "Your colour": the 8 spec 033 member colours in a 4 × 2 grid (gap 8), each a 46 swatch inside a 58 ring (3 px `olive` when selected) with its name under it (13/700 `ink-muted`). **Binding: use the `member-*` tokens; the hex values in the mockups are stand-ins.** Preview row card: avatar + "Leek & bacon quiche" / "Added by {name} · just now". Button "Continue". Root gap 14, top padding 52 so it fits a 844 px screen.

## About you (`OC-Onboarding-JoinAboutYou`, join)
Overline "Step 2 of 4"; title "What should the Martins call you?"; lead "Your name and colour show on lists, recipes and the calendar." Name input. Label row "Your colour" with "{free} of 8 free" on the right. Same grid as create, but a colour already used in the family shows the member's initial on the swatch (18/900 ink) and their first name under it (13/800 ink) and can't be picked. Hint "Colours with a letter are taken, so everyone stays easy to tell apart in the calendar." Preview row: avatar in the picked colour + "Swimming" / "Saturday · 10:00 · Léa". Button "Continue" → Your settings.

## Name your Cocon (`OC-Onboarding-NameCocon`)
Title "Name your family's Cocon"; lead "This is what your family sees when they join, and at the top of Home." Input "Family name" with hint "Usually your last name. You can change it any time in Settings." Preview card (`surface-soft`, radius 28): a 54 `surface-card` tile with the Cocon mark (`Logo` 32; the canvas draws a honey tile with a house), "The {name} Cocon" 22/900, "1 member · {name}", and a white inner card with the invite message. Button "Create The {name} Cocon" (live).

## Settings (`OC-Onboarding-Settings`, `OC-Onboarding-JoinSettings`)
Title "We set things up for you" (create) / "Make it feel like yours" (join). Sage tag "✓ From your phone" + "Tap anything to change it."
- **Just for you** card (both paths; units and week start are each person's, decision 25 and build plan Q5): Language row (chevron → Menu › Language's choices in a sheet, a centred card from 600), Time format with live sample right ("Dinner at 19:30") and a light segmented control 24-hour | 12-hour, Units with sample ("250 g · 200 ml · 180 °C") and segmented Metric | Imperial, "Week starts on" → Monday (chevron → sheet: Monday, Sunday). Segmented items are 44 tall (`control-md`); the canvas draws 40.
- **For the whole family** (create): "Where you shop" / hint "Pack sizes on the grocery list" → Europe (chevron → sheet: Europe, US). It follows the region on first detection only, not the Units toggle (spec 085 FR-007; the canvas links them).
- **Shared by {family}** (join): Where you shop read-only on `surface-soft`, value `ink-muted`, then the caption "{owner} chose these for the whole family, so everyone's grocery list matches. Change them together in Settings." (The canvas still shows Units and Week starts on here.)
- Button "Looks good". No Skip.

## Assistant (`OC-Onboarding-Assistant`, `OC-Onboarding-JoinAssistant`)
Overline "Step 4 of 6 · Optional" / "Last step · Optional"; Skip top-right. Copy in spec 087 FR-002/003 (binding). Create shows a sage example-prompt callout; join shows instead a `surface-soft` callout with the member avatar: "Gabriel already uses **Claude** with your Cocon." Three radio cards (white, radius 22, 2 px `olive` border when selected, 44 initial tile, name 17/900, sub-line 13/600, radio 24). Footer caption about attribution and undo. Buttons "Connect {name}" and "I'll do it later in Settings".
Built (spec 087): the cards are `RadioCard` with `tile` and `sub` (tiles in Settings › AI assistants' letters and colours). Create pre-selects nothing (build plan Q6) and the main button reads "Pick your assistant" until a card is picked; join pre-selects the assistant most members use. Two or more members with assistants: "Gabriel uses Claude, Marie uses ChatGPT." (two at most). Connect opens Settings › AI assistants' Connect sheet; coming back to the app checks again, and once connected the next step opens. Closing the sheet without connecting: warn line "That didn't connect. Try again or do it later in Settings."

## Plan (`OC-Onboarding-Plan`) — create only
Title "Everything is free while you settle in"; lead "One plan covers the whole family. No card needed today." Timeline card: three rows with 32 numbered discs (first `honey`, others `surface-soft`). Two radio cards: "1 month free" / "The standard start"; "[N] months free" + honey tag "[X] of 100 family spots left" + explanation. The timeline labels and the button change with the choice ("Start my free month" / "Join the founding families"). Placeholders [PRICE], [N], [X] come from config.
Built (spec 088, build plan Q7): the second choice is the Founders' circle (spec 080): "Up to 6 months free", honey tag "37 places left" (Gabriel, 2026-12-01), line "Answer a few quick questions every 2 weeks about how your family uses the app. Each check-in adds a free month, up to 6." Its timeline reads "Every 2 weeks · We send you a quick survey. Each one you answer adds a free month, up to 6." and "When your free months end" (Gabriel, 2026-12-01); the button "Join the Founders' circle". Day 30's line: "Keep going for $3 a month, or stop. Your recipes stay yours." (`packages/schemas/plan.ts`). The timeline is the `Timeline` component, the choices `RadioCard size="lg"` with `tag`. No Skip. No places left, or they can't be read: only "1 month free". Lost the last place to another family: the free month, and the toast "The Founders' circle just filled up. You're on the free month." on Invite. A family already in the circle (back on the step) sees it picked, without the tag.

## Invite (`OC-Onboarding-Invite`) — create only, last step
Title "Bring your family in"; lead "The {family} Cocon is ready. Send this to anyone who lives with you or cooks with you." White card radius 28: QR code 148 (placeholder in the mockup, render a real QR of the link), overline "Or say this code", code 32/900 tabular with letter-spacing 4 ("482 917"), caption "Works for 24 hours · ourcocon.com/join", soft "Copy link". Callout "Everyone joins as a full member. You can change roles later in Settings." Buttons: ink "Send invite" (share icon) and "Done for now, open our Cocon".
Built (spec 086): the code is grouped by a space ("482 917"), without the mockup's letter-spacing 4 (no token for it); the caption shows the app's real address ("app.ourcocon.com/join"). While the invite loads the main button spins; if it can't be made, the warn line "Couldn't make your invite. Try again." and the main button reads "Try again". Copy link → toast "Link copied". The same card (QR, code, caption, Copy link, callout) is Settings › Family's invite sheet (OC-SettingsFamily › Invite someone), with "Send invite" and "Stop this invite" in its footer.

## Join (`OC-Onboarding-JoinCode`)
Title "Join your family's Cocon"; lead "Type the 6-digit code from your invite, or open the link they sent you." Six 58-tall boxes (radius 16, 24/900, auto-advance, paste fills all), hint "Pasting the whole link works too." Found card (`surface-soft`, radius 28): sage tag "✓ Invite found", "The {family} Cocon" 22/900, "{inviter} invited you · {n} members", avatar stack + first names. Button "Join the {family} Cocon"; secondary "No code? Ask whoever invited you to resend it".
**States not drawn**: not found / expired / rate limited → field border `warn-border`, fill `warn-soft`, message in `warn` under the boxes, copy from spec 086. No card. The code is looked up as soon as the 6th digit is in; changing a digit clears the card and the message. Expired names who to ask by first name ("Ask Gabriel for a new one.").

## You're in (`OC-Onboarding-JoinDone`)
No top bar. Avatar stack 64 (family + new member), title `display-xl` "Welcome to the {family} Cocon, {name}", lead "{others} know you're here. This is what your family already shares:", three stat tiles (Recipes, To buy, This week; icon 24, number `stat` 28/900, label 13/700), sage tip "Start with the grocery list: tick what you buy and everyone sees it straight away." Button "Open our Cocon" → Home.

## Larger screens (spec 089)
- **Medium, 600–959 px** (`OC-Onboarding-Medium-JoinCode`): the phone layout centred, column max 560, padding 64 top / 40 sides, title 32. Every step follows the same rule.
- **Expanded, ≥ 960 px** (`OC-Onboarding-Wide-*`, drawn at 1194 × 834): left step panel 380 wide on `surface-soft` (wordmark, path title + lead, numbered step list, language button at the bottom); right panel with the step in a centred column, title 32, buttons under the content (main min 240, secondary text button beside it). Two-column groups as listed in 089 FR-004. Welcome and You're in have no step panel.
- Large-screen colour grid: 8 swatches in one row (50 swatch, 62 ring). Digit boxes 64 tall. Code on Invite 40/900.

## Behaviour
- Motion: native push between steps, 250 ms fades; respect Reduce Motion. No confetti.
- Every main button shows a spinner while saving and stays on screen on error (084).
- Large text: titles and leads wrap; the screens scroll when content is taller than the window, with the main button pinned.
