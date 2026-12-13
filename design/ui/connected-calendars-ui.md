# 099 — Connected calendars: UI (binding)

There are no mockups for this feature. This doc is binding for layout, copy and states. Use existing Honey & Olive components (list rows, switches, chips, tabs, primary/secondary buttons, toasts, confirmation sheets, drawer). Keep the tab bar, headers and the rest of the Menu as they are in the app.

What's new: everything below. Placeholders to keep as in the app: the Menu screen itself (only add one row), the Plan detail screen (only add one action).

## Menu row (temporary)

- Row: calendar icon · **Connected calendars** · chevron.
- Placed with the other settings rows. The Menu redesign will move it later.

## Connected calendars screen

- Title: **Connected calendars**
- Intro (secondary text): "See your Cocon plans in Google, Outlook or Apple Calendar."
- List of calendars, one row each:
  - Name (primary)
  - Who's included in short form (secondary), e.g. "Me, Everyone" or "Léa, Tom"
  - Trailing **Copy link** text button
  - Tap the row → Manage screen
- Primary button: **New calendar**
- Empty state: illustration or icon, "Send your plans to your other calendar", "Pick whose plans to include, then add one link to Google, Outlook or Apple Calendar.", button **New calendar**.

## Create flow (full-screen sheet, 4 steps, progress dots)

### Step 1 — Name
- Title: **Name your calendar**
- Field placeholder: "e.g. Family plans"
- Prefilled: "Cocon – {family name}"
- Helper: "This is the name you'll see in your other calendar."
- Button: **Next**

### Step 2 — Who's included
- Title: **Whose plans?**
- Helper: "Plans for these people will show up, whoever added them."
- Chips row: **My plans** · **Whole family** · **Kids** (hidden if the app doesn't know who the children are)
- Tick list: Me (first), each family member, **Everyone** ("Plans for the whole family"), **Other** ("Holidays, school breaks…")
- Default: Me + Everyone
- Button: **Next** (disabled with "Pick at least one person." if nothing is ticked)

### Step 3 — Options
- Title: **What to include**
- Switch, on: **My private plans** — "Plans only you can see in Cocon."
- Switch, off: **Surprises** — "Plans kept secret from someone." When turned on, inline warning: "Anyone who can see this calendar will see these surprises."
- Switch, on: **Plan notes** — "Addresses, links and details you wrote in the notes."
- Collapsed **More options**: **Added in Cocon** (on), **Added by an assistant** (on)
- Button: **Create calendar** (saves, then goes to step 4)

### Step 4 — Add to…
- Title: **Add it to your calendar**
- Tabs: **Google** · **Outlook** · **Apple** · **Other** (default: Apple on iOS, else Google)
- Google:
  1. "Copy your link" → button **Copy link**
  2. "Open Google Calendar" → button **Open Google Calendar** (opens add-by-URL page)
  3. "Paste the link and tap Add calendar."
- Outlook:
  1. **Copy link**
  2. **Open Outlook** → "Add calendar → Subscribe from web"
  3. "Paste the link, give it a name, tap Import."
- Apple: button **Add to Apple Calendar** (webcal link) + "Tap Subscribe when Calendar asks."
- Other: **Copy link** + "In your calendar app, look for 'Add calendar from URL' or 'Subscribe' and paste the link."
- Note under every tab: "Google and Outlook update subscribed calendars every few hours, not instantly."
- Button: **Done**

## Manage screen

- Title: calendar name (tap to edit)
- Sections, same controls and copy as the create flow: **Whose plans?**, **What to include**, **Add it to your calendar** (the tabs)
- Changes save on change; toast "Saved".
- Footer actions:
  - **Reset link** (secondary) → confirmation sheet: "Reset link?" / "The old link will stop working. You'll need to add the calendar again." / **Reset** · Cancel
  - **Delete calendar** (destructive) → "Delete this calendar?" / "It will stop updating in your other calendar. You can remove it there too." / **Delete** · Cancel

## Plan detail: "Add to calendar"

- New action in the Plan's existing action menu or footer: calendar icon + **Add to calendar**.
- Downloads the single-Plan `.ics`. iPhone: opens Calendar's "Add event" sheet.

## Toasts and errors

- Copied: "Link copied"
- Copy failed: "Couldn't copy. Press and hold the link to copy it."
- Save failed: "Couldn't save. Check your connection and try again."
