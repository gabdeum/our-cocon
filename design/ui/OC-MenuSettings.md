# OC-MenuSettings: Menu and settings by who they affect (binding)

For specs 100–103. Replaces the Menu layout in `OC-Menu.md` and the per-app settings pages (`OC-CalSettings.md`, `OC-SettingsRecipes.md`, `OC-SettingsGroceries.md`, the account part of `OC-SettingsFamily.md`). When this doc and a screen source disagree, this doc wins. When either disagrees with an existing component's behaviour, the existing component wins: keep it and tell Gabriel.

**The rule**: settings are grouped by **who a change affects**, not by app. Each settings page shows a scope tag under its title: **Just for you** (sage `#D9E3A8`, olive-deep text, person icon) or **Whole family** (honey `#FFCF5C`, ink text, people icon). Pill: radius 999, padding 6 12, 13/800, 16 px icon, gap 6.

## Screen sources

| Source | Shows | Spec |
| --- | --- | --- |
| `OC-MenuV2.dc.html` | Menu, compact | 100 |
| `OC-MenuV2-Medium.dc.html` | Menu at 744 (medium) | 100 |
| `OC-SettingsAccount.dc.html` | Your account | 100 |
| `OC-SettingsNotifV2.dc.html` | Notifications | 100 |
| `OC-SettingsDisplay.dc.html` | Language & display | 100 |
| `OC-ConnectClaude.dc.html` | Connect Claude sheet (AI assistants) | 100 |
| `OC-SettingsFamilyV2.dc.html` | Family (family name + members) | 100 |
| `OC-SettingsTimes.dc.html` | Times of day | 100 |
| `OC-SettingsKitchen.dc.html` | Kitchen & shopping | 100 |
| `OC-MenuSplit.dc.html`, `OC-MenuSplit-Plan.dc.html` | Menu split view at 1180 | 101 |
| `OC-Plan.dc.html`, `OC-PlanSubscribed.dc.html`, `OC-PlanEnded.dc.html` | Plan: free time, subscribed, free period ended | 102 |
| `OC-Help.dc.html`, `OC-HelpWrite.dc.html` | Help & feedback, Write to us | 103 |

**New and binding**: the Menu's groups and rows, which setting sits on which page, the scope tags, page titles, group headings, row labels and hints written here, the Plan page layout, Help & feedback, Write to us, the Connect Claude steps, the split view.
**Placeholders, keep the app's real version**: tab bar, nav rail, top bar ("Back to Menu"), ListRow, switches, segmented controls, sheets and dialogs, AppTile, member rows, the invite and "Add without app" flows, colour swatches, the AI assistants page body, the Connected calendars pages, sample data (The Demanges, January 3, $3, version 1.4).

## Menu (compact, `/menu`)

Title "Menu" (pinned, spec 050). Then, gap 20:
1. **Profile card**: white, radius 22, padding 14 16: Avatar 52 (member colour, initial), name 18/900, "Your account" 13/700 ink-muted (the source says "Your name, color and sign-in": this doc wins), chevron. Opens `/settings/account`.
2. **Apps**: unchanged AppTiles (Calendar, To-dos, Recipes, Groceries, Timers), 3 columns from compact (was 2). Lists gets a tile when it ships.
3. **Just for you** (group heading 13/900 uppercase ink-muted), one card:
   - Notifications · "Timers, plans, to-dos · quiet at night" (off: "Off")
   - Language & display · "{language} · {units} · {city} time" (e.g. "English · metric · Paris time")
   - AI assistants · "{n} connected" olive-deep / "Not connected"
   - Connected calendars · "{n} calendars" / "None yet"
   Hint under the card: "Only changes the app for you. {other names} keep their own." (one member: "Only changes the app for you.")
4. **Whole family**, one card:
   - Family · "{family name} · {names}"
   - Times of day · "Morning, lunch, evening…"
   - Kitchen & shopping · "{US|Europe} stores · scale · screen on" (each part only when on; scale/screen-on omitted when off)
   Hint: "Changes things for everyone in your Cocon."
5. **Our Cocon**, one card: Plan · the 095 Menu detail (`Free until {date}` / `Subscribed` / `Free period ended` / `Free, courtesy of Our Cocon`) · Help & feedback · "Questions, problems, ideas" · Recently deleted · "{n} item(s)" / "Empty".
6. **Admin** (app admins only): Family check-ins, Free plans. Hint "Only app admins see this group."
7. Footer 13/700 centred: "Privacy · Terms · Our Cocon {version} ({build})".

Rows: ListRow 62 min, 36 icon tile (surface-soft, radius 12), title 16/800, detail 13/700.

## Medium (600–959)

Same single column, the screen's full width (no cap since spec 103), padding 40 24. App tiles stay 3 across (wider). Pages push full screen with "Back to Menu". Tab bar as today.

## Your account (`/settings/account`, Just for you)

Header block: Avatar 64 + name 22/900 + role ("Owner of your Cocon" / "Can edit").
- **About you**: "Your name" (value row, existing rename flow).
- **Your color**: the existing colour swatches (spec 033), 4 per row; hint "Your plans and to-dos show in this color for everyone."
- Card: "Sign out" · "Delete my account" (danger) · "Delete family" (danger, **owner only**), hint (owner only) "Only the owner sees Delete family. It removes the family and everything in it for everyone." Dialog copy unchanged (`settings.account.*`).

## Notifications (`/settings/notifications`, Just for you)

Lead: "On this iPhone. Your phone’s settings can still turn them all off." Off and web states unchanged.
- **Timers**: "Timer on Lock Screen" / "Countdown on the Lock Screen and Dynamic Island" · "Ring when a timer ends" / "Even when the app is closed".
- **Plans**: "Remind me before plans" / "For plans that have a reminder" · "Remind me about" segmented: "Plans I’m in" · "All family plans" · "Default reminder" / "For new plans" › (existing choices). Hint: the existing `managedHint`.
- **To-dos**: one switch "When a to-do is due" / "Only to-dos given to you. A nudge every hour until it’s done." (the existing `todo_on`; no separate nudge switch).
- **Lists you follow** (118): one switch "When something new is added" / "At most once a day for each list" (`lists_on`).
- **Quiet hours**: switch "Pause at night" / "To-dos and list news wait until morning. Timers and plan reminders still ring." · row "Quiet hours" "{from} – {to}" › (existing sheet). Switch off: the row hides and nothing is held.

## Language & display (`/settings/display`, Just for you)

Sub: "How Our Cocon looks and reads for you."
- **Language & units**: "Language" / "For menus and buttons" › `{name}` (pushes the existing `/settings/language`) · "Units" segmented "Metric · g, ml, °C" · "Imperial · oz, °F", hint "A recipe’s ⋯ can switch them for one visit".
- **Time**: "Time zone" / "Your plans and to-dos show in this time" › `{city}` · "Time format" segmented (Automatic · 24-hour · 12-hour), hint "Automatic follows this phone" · "Week starts on" (Automatic · Sunday · Monday).
- **Calendar**: "Opens on" (Month · Week · Day · Agenda) · "Show birthdays" / "Also on Home, 3 days ahead" · "Fade past days" / "So today and what’s next stand out".

Time zone sheet (not drawn, BottomSheet): title "Time zone", lead "Your plans and to-dos show in this time. The rest of the family keeps theirs." Options (RadioCard): "This phone’s time zone ({city})" · "The family’s time zone ({city})" (only when different). See spec 100 FR-008.

## AI assistants (`/settings/ai`, Just for you)

Page unchanged apart from the scope tag. Claude's Connect sheet (`OC-ConnectClaude.dc.html`) no longer asks for the address:
1. "Open Our Cocon in Claude’s directory." Button (olive) **Open Claude’s directory** → `https://claude.ai/directory/our-cocon` (browser).
2. "Sign in to Claude if asked, then tap **Connect**."
3. "When Claude asks, sign in to Our Cocon and tap **Allow**."
Note (surface-soft): "It opens claude.ai in your browser. Once added there, Our Cocon works in the Claude app too." Then the existing "I've done this — check connection". `notYet` points to step 2. ChatGPT works the same way from its plugin page (`OC-Connect.md` › Connect sheet). Gemini keeps its address steps.

## Connected calendars (`/settings/connected-calendars`, Just for you)

Unchanged (spec 099) apart from the scope tag and its new Menu row.

## Family (`/settings/family`, Whole family)

- First card: "Family name" / "Everyone sees it, and it shows on invites" › `{name}` (owner: existing rename; others: read-only, no chevron). Hint "Only {owner}, the owner, can change it."
- **Members**: the existing member list, Invite someone (ink), Add without app (dashed), with their existing copy and sheets. Note "Invites work for 24 hours…" stays as today.
- Your account and the Founders' circle are no longer here.

## Times of day (`/settings/times`, Whole family)

The existing five slots as value rows "{slot}" › "{start}–{end}" (existing sheet), hint "Used when anyone picks “Morning” or “Evening” instead of an exact time." Lock note (lock icon, 13/700): "Only {owner}, the owner, can change these." Non-owners see values without chevrons.

## Kitchen & shopping (`/settings/kitchen`, Whole family)

- **Shopping**: "Where you shop" segmented "US" · "Europe" + the existing example chip ("Recipe needs 300 ml cream → Buy 2 × 20 cl") · "Round up to store sizes" / "Off: shows only what recipes need".
- **Cooking defaults**: "We have a kitchen scale" / "Off: cups and spoons instead of grams" · "We have a thermometer" / "Off: hides temperature checks in steps" · "Keep screen on while cooking" / "So it doesn’t lock with floury hands". Hint "Each recipe can still change these for itself."
The Groceries tab's settings sheet stays (same two shopping settings).

## Split view (≥ 960, spec 101)

Nav rail (Menu active) · Menu pane 360 wide, scrolls on its own: title, profile card (44 avatar, "Your account"), app tiles shrunk to To-dos and Timers (2 columns), then the same groups with rows **without details** (50 tall, 32 icon tile, counts trailing for AI assistants, Family, Recently deleted) · the selected page in a rounded panel (`#FFFCF1`, radius 30, margin 12), content the panel's full width (no cap since spec 103), no back link. Selected row: surface-soft background, 900 weight, white icon tile, `aria-current="page"`. Opens on the last page opened on this device, else Your account. Page panes 880+ wide flow their groups into 2 columns, top to bottom then the next column.

## Plan (`/settings/plan`, Whole family, spec 102)

Status card (radius 22, padding 16 18) then content:
| State | Card | Below |
| --- | --- | --- |
| Free time | honey: "Free until {date}" 20/900 + "Every feature, for everyone in your family. After that, one subscription covers the whole family." + days-left bar (8 tall, ink on 12% ink) + "{n} days left" | Price card · Founders' circle (founders) · legal |
| Free period ended | warn-soft `#FFE3C2`, warn `#8A4B00`: "Free period ended" + `readOnlyBody` | Price card · legal |
| Subscribed | sage, olive-deep: "Subscribed" + "By {name} · renews {date}. Everyone in your family can use everything." | Subscriptions list (Avatar, "{name}’s subscription", "{price} a month · renews {date}") · **Manage subscription** (ink, subscriber only) · Restore purchases (olive link) · note · legal |
| Complimentary, grace, both subscribed, web | existing 095 copy in the same status card (sage / warn-soft) | as today |

**Price card** (white, radius 28, padding 22 20): price 40/900 from StoreKit + "per month for the whole family" · the three `paywall.benefits` (32 sage icon tiles) · **Subscribe** (ink, 56 tall, 18/900) · note under it in free time: `plan.early` · "Restore purchases" (olive link, centred).
**Founders' circle** (founders only): honey star tile, "Your family is a founder" / "A 2-minute check-in every 2 weeks. Each one adds a free month, up to 6." · "Leave the circle" (danger) → existing dialog. Hint "Only founder families see this." A family that never joined, from its 7th day and while places are left, sees the same tile with "Join the Founders' circle" / "A 2-minute check-in every 2 weeks. Each one adds a free month, up to 6." and a chevron, hint "{n} of 100 places left": it opens the invite sheet (spec 080 FR-010). Not on the sheet a refused write opens.
**Legal** 13/600 ink-muted: `paywall.legal`, then "Terms of Use · Privacy Policy" links.

## Help & feedback (`/settings/help`, no scope tag, spec 103)

Sub: "Stuck, or got an idea? We read everything."
- **Write to us**: "Report a problem" / "Something isn’t working" · "Share an idea" / "What would make your Cocon better?" · "Ask a question" / "A real person answers" → Write to us with that topic picked. Hint "We usually answer within two working days, by email."
- **Founders' circle** (founders only): "Next check-in in {n} days" / "2 minutes · adds a free month" + soft "Answer now" (opens the check-in when one is open; else hidden). Hint "Only shown to founder families."
- **Quick help** (external icon): "Link your AI assistant" → `ourcocon.com/support#connect` · "Common questions" → `#faq` · "Your information" → `#data`. Hint "Opens ourcocon.com/support."
- "Rate Our Cocon" / "On the App Store" → `{appStoreUrl}?action=write-review`, hint "Opens the App Store’s review page." Hidden without `appStoreUrl`.
- Footer: "Our Cocon {version} ({build}) · Copy app details" (copies version, build, platform, OS and device model; toast "Copied").

## Write to us (sheet, spec 103)

Top: "Cancel" (olive) · title "Write to us". Segmented "A problem" · "An idea" · "A question". Textarea label: "What happened?" / "What’s your idea?" / "What’s your question?" (per topic), 6 rows, hint "Tell us what you tapped and what you expected." (problem only). Switch "Include app details" / "App version, iPhone model and iOS. Never your plans or recipes." (on). Note "We’ll reply to {account email} within two working days." Bottom bar: **Send** (ink, disabled while empty). Sent: sheet closes, toast "Thanks! We'll get back to you within two working days." Failed: toast "Couldn't send. Check your connection and try again." (text kept). No screenshot in this version.
