# OC-RecipeLists: recipe lists, sharing, More recipes, editing by link, list notifications (binding)

For specs 114–118. Designed on the claude.ai canvas "Our Cocon — Share and find lists" (https://claude.ai/artifact/EzbftFfKYQyA1mVJK4o3Uq) from main @ 07dd6b5. When this doc and a screen source disagree, this doc wins. When either disagrees with an existing component's behaviour, the existing component wins: keep it and tell Gabriel. Tokens, type and sizes as in `OC-Lists.md` and `OC-MovieListsFollow.md`.

## Screen sources

| Source | Shows | Spec |
| --- | --- | --- |
| `OC-ListsKinds` | Lists tab, changed parts: chips, row details (its "Find lists to follow" row: 119, `OC-FindLists.md`) | 114, 115 |
| `OC-ListNewRecipes` | New list with Recipes picked (its follow row: 119, `OC-FindLists.md`) | 114 |
| `OC-RecipeListChoose` · `OC-RecipeListAuto` | step 1, choose recipes · step 2, new recipes | 114 |
| `OC-RecipeList` · `OC-RecipeList-Wide` | our recipe list | 114 |
| `OC-RecipeListSettings` | its settings | 114 |
| `OC-RecipeInLists` · `OC-RecipeAddToList` | recipe page, changed part: the lists chip · the sheet it opens | 114 |
| `OC-RecipesListPill` · `OC-RecipesListPicked` | Recipes tab, changed parts: the More recipes button and the Lists pill · one list picked | 114, 116 |
| `OC-RecipesListPicker` | the sheet the pill opens | 114, 115 |
| `OC-SharedRecipeList` | public page of a recipe list, language menu open | 114, 115 |
| `OC-ListShareChoice` | share sheet, Public picked | 115 |
| `OC-ListShareWish` · `OC-ListShareNotes` · `OC-ListShareGift` | the same for a wish list, Notes, a wish list in Gift list mode | 115, 117 |
| `OC-ListsFollow` · `-Medium` · `-Wide` | Lists to follow, every kind (retired by 119: `OC-FindLists.md`) | 115 |
| `OC-RecipeListFollowPreview` · `OC-WishListFollowPreview` | a list before following | 115 |
| `OC-RecipeFollowPreview` | another family's recipe before saving | 115, 116 |
| `OC-RecipeFollowed` · `-Wide` | a followed recipe | 115 |
| `OC-MoreRecipes` · `-Search` · `-Lists` · `-Wide` | More recipes | 116 |
| `OC-RecipesNoMatch` | Recipes tab, changed part: nothing found | 116 |
| `OC-SharedNotesEdit` · `OC-SharedWishEdit` | public pages a guest can edit | 117 |
| `OC-SharedRecipeEdit` · `OC-SharedMovieEdit` | public pages of a recipe and a movie list people can edit, one row's ⋮ open | 120 |
| `OC-ListsSharedWithUs` | Lists with the lists other cocons share | 120 |
| `OC-ListEditedByGuest` | the family's list after a guest's change | 117 |
| `OC-NotifLockList` · `OC-NotifSettingsLists` · `OC-FollowedListNotif` | Lock Screen · Notifications, changed parts · a followed list's settings | 118 |

**New and binding**: the layout, copy and states of what each spec adds or changes.
**Placeholders, keep the app's real version**: tab bar, rail, TopBar, sheet and popover chrome, `ListRow`, `RecipeItem`, the recipe page around the changed parts, `GiftCard`, note rendering, the Lock Screen, photos (drawn as tiles with a letter), sample names and numbers, the grey area behind sheets.

## Design system check (main @ 07dd6b5)

- **Existing, unchanged**: TopBar, BottomSheet, ListRow, SearchField, Pill, FilterButton, RowScroll, SegmentedControl, RadioCard, RecipeItem, GiftCard, LinkField, ShareTile, Switch, SettingRow, Callout, Toast, Dialog, Button, the note editor.
- **Existing, changed**: `TabHeader` action (takes an IconButton beside New); `Pill` (optional trailing down arrow); `ListTypeIcon` (kind `recipe`: honey tile, recipes icon); `ListCard` (square photos for recipes and wishes, 2:3 posters stay for movies); `ActionMenu` (an item can be ticked); `LanguageSwitch` (icon and menu, was a pill row); `ShareLinkSheet` (115's order).
- **New** (`add-component`): a globe `language` icon; the "Save this recipe to change it" bar; the lists chip on the recipe page. Check first whether an existing component covers the last two.
- **Drift settled (code wins)**: `OC-ListShare` shows the time pills first; the code's sheet is the base, reordered by 115. The code opens a Notes link with editing on; 117 makes Just look the default (the point of the change). 112's meta always names "· Cocon": from 115 only Trakt is named.
- **Name check**: no existing table, route, event or component uses `list_recipes`, `/recipes/more`, `more_recipes_*`, `list_news`. "Notes" is also the label of a Plan's and a To-do's text: same word, same format, never on the same screen.

## Recipes tab (114, 116)

- Header: title, a 44 round white IconButton with the `people` icon ("More recipes, from other families"), then New, 8 apart.
- Quick filters in one scrolling row, never two: Filters (ink) · **Lists ⌄** · In season · Under 30 min. With a list picked, the pill is honey with its name (one line, cut at 180 wide).
- Heading: "All recipes · 58", or "{name} · 14" with "Open list" (underlined link) on the right.
- "Show recipes from" sheet: All recipes (recipes icon), Only ours (house icon, only when a list is followed), then each list with its count; a followed one reads "{maker} · {n} recipes". A tick on the chosen one; a tap picks and closes.
- Followed recipes: third line "From {maker}" in olive.
- Nothing found: today's message and button, then the dashed row "Look for “{q}” in other families’ recipes / Recipes people share in Cocon".

## Making a recipe list (114)

- New list: kinds in one card (Notes, Wish list, Movies & series, Recipes), "Or follow a list people made", Name, "Choose recipes".
- Choose recipes: title, the list's name under it, search, "{n} of {total} selected" left and Select all / Deselect all right (underlined, 44 high), rows with a checkbox 26, photo 44, name 16/800, "{time} · Serves {n}". The whole row is the target. Next stays at the bottom.
- New recipes: one card with the switch, then "Create list".
- The list: `OC-RecipeList`. Line "{n} recipes", plus "Public · {n} families follow" when public.
- Add to a list: the recipe's photo 44, title, name; rows with Add (ink) / Added (sage); New list.

## Share sheet (115, 117)

1. Title "Share “{name}”", Close.
2. The choice: one card, two rows of 72, icon tile, label 16/900, hint 14/600, radio on the right. Or the sage callout for link-only kinds.
3. "What they can do" with Just look · Edit (117), only where it applies.
4. "Shown as **{name}** · Change" when public.
5. Link field with "Copy link" (ink).
6. "Works until you stop sharing · Change" with the link choice only.
7. Message · Email · More, then "Copy as text" and "Stop sharing" (brown) as underlined links.

Gift list mode keeps "Let guests say “I’m getting this”" in place of 3.

## Lists to follow and a list before following (115)

**Since 119, Lists to follow shows one kind at a time and has no chips: `OC-FindLists.md` replaces what this section says of that page and its ways in.** A list before following is unchanged.

- As 112's build, minus the overline. Chips All · Recipes · Movies · Wishes. Meta: "{maker} · {n} recipes · {n} follow".
- Buttons Follow (olive) and Make a copy (soft). Hint for recipes: "Following shows its recipes in your Recipes and tells you when there are new ones. A copy makes them yours to change." For wishes: "Following keeps it in your Lists as {maker} made it, and updates it when they change it. A copy is yours to change."
- End: "Report this list" and "Hide {maker}’s lists", underlined, side by side, wrapping when long.

## Another family's recipe (115, 116)

- Before saving: photo, name, description, chips (time, maker on sage, its list with a chevron), Servings, Ingredients · Steps, "Report this recipe", then "Save to our recipes" pinned with "Or follow the list to get all its recipes".
- Followed: the normal recipe page with only Share on the right, the same chips, the soft bar "Save this recipe to change it" with Save (ink), and the usual Groceries button and Start recipe. Share makes no link of its own: it shares the public list's link.

## More recipes (116)

- Back, title 28/900, search, Recipes · Lists (segmented). Rows: photo 64, name 17/900, "{time} · Serves {n}", maker in olive, + 44 round soft, or a sage tick when saved.
- Lists side: "Your lists" (ListRow, ⋮), then "From other families" (`ListCard`).

## Public pages (115, 117)

- One top line: "Shared by {family}", the tag View only or You can edit, and a 44 globe button ("Language"). Its menu lists English, Français, Español with a tick. No row of buttons.
- You can edit, Notes: "Add to the checklist" and "Edit" pinned at the bottom, as in the app. Wish list: "Add an item".
- In the app after a guest's change: "Changed via the shared link · 2 min ago" with Undo, under the list's name.

## Notifications (118)

- Page: the group between To-dos and Quiet hours. Followed list's settings: a card with the switch between the list card and Make it ours.

## Width tiers

- Compact < 600: as drawn at 390.
- Medium 600–959: sheets become centred cards (065); Lists to follow and More recipes in two columns; the Recipes tab as compact.
- Expanded ≥ 960: a 440 column beside the open list or recipe, the open row outlined olive.

After building each spec, add an "As built" section here.

## As built (114, 2026-12-30)

What shipped, where it differs from the sources above or fills in what they leave open:

- **Left out until their spec**: the More recipes button and the "Look for…" row (116); Only ours, followed lists in the picker, "Or follow a list people made" for recipes and the "Public · {n} families follow" line (115).
- **New list**: Choose recipes and New recipes take the New list sheet's place (sheet to sheet, with Back). Going back keeps the ticks. After Select all the switch starts on; any other choice starts it off.
- **Choose recipes**: photos are 40, the size every `ListRow` leading has (drawn 44). All ticked reads "All {n} selected". Over 500: toast "A list can hold up to 500 recipes."; not saved: "Couldn't save. Try again." and the ticks stay. From a list, Save sends only what changed, so a recipe that joined meanwhile stays.
- **The list**: `RecipeItem` rows as on the Recipes tab, two columns beside the Lists column. The search field is hidden while the list is empty. "Choose recipes" is greyed offline.
- **Recipe page**: the chip is a `MetaButton` after the source; it waits until the lists are known.
- **Recipes tab**: a picked list stays through a recipe, its sheets and Timers, and is forgotten on any other tab (NC-37); New list opened from a recipe's Add to a list keeps it. In "Show recipes from", lists have the recipes tile, like All recipes (drawn with a photo). A list deleted meanwhile falls back to All recipes.
- **Shared page**: rows without who added them, two columns from 600; the footer is every shared list's ("View only · shared until they stop sharing · Made with Our Cocon"); a recipe opens at `/l/[token]/recipes/[id]` as a shared recipe does, and Save to my recipes works there too. A recipe that has left the list: "This recipe is no longer shared."

## As built (115 part A: following and saving, 2026-12-30)

What shipped, where it differs from the sources above or fills in what they leave open:

- **Left for part B**: the share sheet, the Public choice and its limits, the globe language menu, "Public · {n} families follow" on one's own list, and **Share on a followed recipe** (it shares the public list's link, so it comes with it). The recipes hint left out "and tells you when there are new ones" until 118.
- **Lists to follow** (one kind at a time since 119, `OC-FindLists.md`): Trakt is only asked for movies. Recipe and wish cards show square photos: 58 in a tile, at the bottom of the posters' height only when a poster card shares the row.
- **Before following**: rows are a new component, `PublicItemRow` (photo 56, name, one line, + or a sage tick). From 600 they are white cards in two columns. The tick shows only for a recipe the family saved; following alone leaves the + (NC-38). A recipe is saved from the + at once; an item's + opens "Add to…". A wish list has its tags as pills. No separate "+ 7 more" page: it loads the rest in place.
- **A recipe before saving**: `/recipes/more/[ref]`. It has the shared recipe's Servings, Ingredients and Steps, with a step's time as text, not a timer. The source line has its own chip after the maker's. Once saved, the page becomes the family's recipe, with the toast "Saved. It’s yours to change."
- **A followed recipe**: the normal page without Edit; the chips add its source line. Servings, units, groceries and cooking work as on any recipe; "Report this recipe" ends the page. Save is the same row, unlinked from its maker, so its cooking history and groceries stay.
- **Followed lists**: "Following · by {maker}" over the name. Settings: the list card, Make it ours, Unfollow, with a hint for each kind. A recipe in it that the family saved shows as ours.
- **Hide**: hiding also unfollows that maker's lists; Undo in the toast brings back both (NC-39).
- "Makes 40" and the separate "Serves 8" chip in the drawings are sample data (NC-42): recipes have "Serves" only, and Servings shows it.

## As built (115 part B: the share sheet and Public, 2026-12-30)

What shipped, where it differs from the sources above or fills in what they leave open:

- **The choice**: a card of two `ListRow`s with a radio at the end, 64 tall with 36 icon tiles, the row's own sizes (drawn 72). It saves at once and goes back if refused.
- **Before a link exists** the field says "No link yet"; Copy link, Message, Email and More make it. Stop sharing shows only with a link.
- **Shown as · Change** opens Shown as and A line about it in place, with Save. Refused words: "Please choose other words: “…”" under the choice.
- **Lines under Shown as**, when they apply: "It shows in Lists to follow from {n} recipes.", the wish list's "Everyone else can look…", and "New recipes join this list by themselves, so they’ll be public too."
- "Opened by …" is a line of its own under "Works until you stop sharing · Change". Change shows the How long pills in place.
- **Notes** kept "Let people edit it" until 117, which replaced it (NC-33); Gift list mode keeps its switch, on for new links (NC-34).
- **Private again**: "Make it private?" with Make it private / Keep it public. In List settings, Only me and Gift list mode ask the same and add "The link you shared will stop working."
- **"Public · {n} families follow"** is under the name of our recipe, movie and wish lists.
- **Share on a followed recipe** opens the system share sheet with the public list's name and link; no sheet of ours.
- **Language**: the globe is the 40 round button of the top bars, with a 44 target. On recipes, plans and groceries it's in the header bar, after the tag. A public movie list's page has no "To watch" chip.

## As built (116, 2026-12-30)

What shipped, where it differs from the sources above or fills in what they leave open:

- **Rows** are `PublicItemRow` cards at every width: name 17/900, line 14/600, maker 13/800 olive (drawn 16, 13 and 13/700; the drawings now follow). While searching there's no heading above them. "+ {n} more" at the end, 20 at a time.
- **Recipes tab**: the More recipes button has no shadow. The "Look for…" row carries the words in memory, never in the address.
- **Lists**: "From other families" is one flat group, without "For the season", and leaves out lists already under "Your lists". A search in our lists also looks at their recipes, and shows up to two.
- **States**: loading shows row skeletons; too many searches: "Too many searches for now. Try again later."; nothing public yet: the same sentence on both sides.
- **From 960**: the first recipe is open at the start, on the Lists side too; our lists and other families' lists open on their own pages. Saving keeps the recipe open, with "Open" and "In our recipes" in place of Save.
- "Makes 40" in the drawings is now "Serves 8" (NC-42).

## As built (117, 2026-12-30)

What shipped, where it differs from the sources above or fills in what they leave open:

- **What they can do** saves at once. A Notes link from before shows neither choice, with "They can tick boxes" under them. A link that was public can't become Edit, because others may still have it: "This link was public before. To let people edit, stop sharing and make a new link."
- **Notes page**: the two pinned buttons are 52 tall (drawn 58; the drawing follows), so both fit on a phone. "Add to the checklist" turns into a field with a round +, which stays for the next one. Where that label doesn't fit (French, Spanish) it reads "Add". With no checklist, or several, there's only Edit, as in the app.
- **Editor**: the family's, without the name. When the text can't be saved, a warning over it says why, with "Copy my text", and "Reload" when the list only moved on.
- **Wish list page**: items show as boxes or rows, as the family chose. The form has Name, Price, Currency, Link, Tags and Note, then Delete item; a card over the list from 600. "Open link" only opens the shop.
- **The family's list**: "Changed via the shared link · 2 min ago · Undo" takes the place of "Edited by …", or sits under it when a member edited since. On a wish list it's under the count. The bottom bar is the app's own (the drawing follows).
- **Undo** asks first when the family changed the same things since: "Undo what changed via the link?", Undo / Keep the list.
- A guest's tick now reads "Changed via the shared link" too (106 said "Ticked").

## As built (118, 2026-12-30)

What shipped, where it differs from the sources above or fills in what they leave open:

- **Followed list's settings**: the card sits right under the list's card, before Who sees it (movies and wishes). The words follow the kind: "Tell me about new recipes", "… new titles", "… new items". Offline the switch is greyed.
- **Turned off in Notifications**: the switch shows off and greyed; the hint is an underlined link that opens Notifications (`SettingRow` gained `onHintPress`). It also shows when notifications are off for Our Cocon in iPhone Settings: that page says how to turn them back on.
- **Ask sheet at the first Follow** (not drawn): "Hear about new things", "Turn on notifications to know when something new is added to a list you follow, at most once a day for each list." It's the same sheet as for timers and reminders, so it shows once in all, not once for each.
- **On the Lock Screen**: "Les Martin added Stollen" for one, "Les Martin added 2 recipes: Stollen and Mulled apple juice", "Les Martin added 10 recipes: Stollen, Mulled apple juice and 8 more". One of Trakt's own lists says "Trakt added …". In French and Spanish there's no verb, which would have to agree with the maker's name: "Les Martin : 2 nouvelles recettes, Stollen et Jus de pomme chaud".
- While the app is open it shows as the banner reminders use, with Open.

## As built (120, 2027-01-01)

- **Every shared page** (Notes and wishes too, not redrawn) has "Add to your cocon" under the title: a soft button with a plus. On a recipe list people can edit, a hint under it: "Then you can put your own recipes on it. They stay yours." Once added: "In your cocon" with Open.
- **Rows people can edit** end with a ⋮ (44, inside the card) that opens the menu sheet, as on the Lists tab: the row's name as its title, then the red "Remove from the list" with the trash icon. From 600 it's the popover at the ⋮. Then a toast with Undo. Never an X, nor a dropdown.
- **Movie list**: "Add a movie or series" pinned at the bottom opens the app's search sheet, with "In the list" and "Added" tags.
- **A recipe from another cocon** says "From The Martins" under its meta, on the page and in the family's app.
- **Lists**: a "Shared with us" group after All lists, rows with the kind's tile, "Shared by {names} · 4 recipes". Beside the column from 900, like the family's lists.
- **The list in the app**: the public page without the language button, a back button and a bin in the top bar, and "Add your recipes" pinned at the bottom of a recipe list: the Choose recipes sheet with that title. The bin asks "Remove “Sunday dinners” from your cocon?", Remove / Keep it.
- **A recipe another cocon put on a list** has no Share button: it has no link of ours, and its maker's isn't public.
- **Share sheet**: "What they can do" also shows for movie and recipe lists.
