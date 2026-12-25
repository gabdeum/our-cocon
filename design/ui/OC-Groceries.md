# OC-Groceries — Groceries

Source `screens/OC-Groceries.dc.html` (US store), `screens/OC-GroceriesEU.dc.html` (European store), `screens/OC-GroceryRecipeMenu.dc.html` · Route `/groceries` · Specs 020, 021, 031, 051, 052

## Layout
0. Below 600 (spec 105): a page over Lists laid out as every other list: TopBar with "Back to Lists", Share and Grocery settings, its title fading in on scroll; the big title and the sub-line under it (Presence at their right); no tab bar; Back and the swipe go to Lists wherever it was opened from. Beside the Lists column from 960: the same, without back. As its own tab from 600: no TopBar, the ScreenHeader below.
1. ScreenHeader "Groceries"; sub-line "{n} items to buy · shared with family" ("1 item"); right: presence "{name} is shopping" (when someone else ticked in the last 10 min; never yourself).
2. Add row: input (hidden label "Add an item", placeholder "Add an item, e.g. 2 lemons") + olive square "Add item". No hint under the input. Pinned: it sticks under the status bar (under the TopBar on a page) once it reaches it, with the TopBar's hairline and shadow; the title scrolls away (spec 050 FR-007).
   - "Grocery settings": IconButton `--round` (settings icon) at the title's right on the tab (in the TopBar on a page), after the Presence pill when someone is shopping; it opens the Grocery settings sheet (spec 050 FR-007).
3. One soft card per linked recipe, with two hit areas (spec 052 FR-006):
   - **Body:** thumb, "{recipe}", "{k} items on the list · serves {n}" ("1 item on the list"; the servings it's on the list for, spec 022), with no chevron (the board draws one; removed at Gabriel's ask). Tapping it opens the recipe at the card's servings. Screen reader: "Open {recipe}".
   - **"…":** a vertical "…" button (`more-vertical`, 48 × 60) at the card's right; it opens the recipe card menu. Screen reader: "More for {recipe}".
   - A recipe in Recently deleted: the body does nothing and reads "From a deleted recipe"; its menu keeps only "Remove its items".
4. Aisle groups in catalog order (spec 031): overline aisle name; white list group; rows in alphabetical order of the name shown (ticked ones too, so nothing moves when ticked). One row per thing still to buy (spec 022): everything of the same catalog entry, or the same name for custom items, is one row whoever added it, its amounts added up in the unit of the item added first ("Apple: 15 pieces" from 11 pieces and 600 g, through the catalog's piece weights and densities; counts round up; "11 pieces + 600 g" when they don't convert). Ticked items make their own row. Rows:
   - checkbox · title line "{name}: {to buy}" (800) then " (need {amount})" (15/600 ink-muted) · source sub-line (13/600 ink-soft, line-height 1.35; spec 051 FR-009): from one recipe, "In recipe: {detail}" ("In recipe: grated"); from several, "In recipes: {detail} · {detail}" (each detail once, in recipe order: "In recipes: for the pan · cold, cubed"); from recipes whose ingredient has no detail, no line; typed in, "Added by {member}" (also when an assistant added it for them; never "via"); "From a deleted recipe" once its recipe is in Recently deleted or gone (spec 018). The detail is copied from the recipe when the item is added. A row from several sources names each once, recipes first, joined by " · ": "In recipe: grated · Added by Mia"; when more than one person typed it in, "Added manually" instead of their names
   - the title line reads "Heavy cream: 1 pint carton (need 300 ml)"; "(need …)" is left out when what to buy is exactly what's needed ("Pumpkin: 1 kg loose", "Lemon: 2 pieces"); counts always say pieces ("1 piece", "2 pieces", "½ piece"). The name is the catalog's singular when it's the same word as typed ("2 lemons" → "Lemon"); a name the matcher only got close to stays as typed ("Meyer lemons"); just "Salt" when there's no quantity. No leftover is shown.
   - no pack known (not in the catalog, no packs for the store, or a custom item without its own size; spec 052 FR-004): the amount in store units, rounded up, as if bought by weight. US: weight in whole oz under 4 oz, then ¼ lb steps ("Za'atar: 2 oz (need 50 g)", "1¼ lb"); volume in whole fl oz under 32 fl oz, then ½ qt steps ("1½ qt"). Europe: weight in 10 g steps under 100 g, 50 g up to 1 kg, then 0.1 kg ("1.3 kg"); volume in 50 ml steps under 1 L, then 0.25 L ("1.25 L"). "(need …)" is left out when it's the same ("Guanciale: 400 g"). Pieces and pinches as they are ("Banana leaves: 4 pieces", "1 pinch"). Amounts that don't add up are converted one by one ("11 pieces + 1¼ lb"). Round-up off: converted to the store's units to one decimal, without steps ("1.8 oz (need 50 g)").
   - trailing: a vertical "…" icon button (`more-vertical`, 44 × 44, ink-muted, vertically centred; screen reader: "Edit {name}"), beside the row rather than inside it; it opens the row menu.
5. Under the list (spec 052 FR-007): a two-column grid, 10 px gap, two equal buttons 52 px high, fully rounded: `Button --soft` "Clear done" (screen reader "Clear done items"; disabled when nothing is ticked) and `Button --danger-outline` "Clear all" (screen reader "Clear all items"; disabled when the list is empty).
6. TabBar (Groceries active), from 600 only.

## Aisles (fixed order)
Produce · Bakery · Dairy & eggs · Meat & fish · Dry goods · Spices & baking · Frozen · Drinks · Household · Other

## States not drawn
| State | Copy |
| --- | --- |
| Empty list | "Your list is empty." · "Add items above, or from any recipe with “Add to groceries”." |
| Clear all items | Dialog (warning icon): "Clear all {n} items on the list?" ("Clear the 1 item on the list?") / "This removes every item, ticked or not, for everyone in the family. You can undo it right after." · "Clear all items" · "Keep the list". Confirming clears them all and shows StatusBanner "Cleared {n} items" with "Undo". |
| One or more ticked | "Clear done" at the end of the list is enabled. Pressing it removes ticked items and shows StatusBanner "Cleared {n} items" with "Undo". Nothing is cleared automatically. |
| Item in Other | row long-press menu "Move to…" with the aisle list; the choice is remembered for the family |
| Sync failed | the tick reverts; StatusBanner warn "Couldn't update. Try again." (also when Clear, Remove, Undo, Edit or Move to… fails) |
| Add failed | StatusBanner warn "Couldn't add this item. Try again." (the text stays in the field) |
| Merged, no amount | StatusBanner "Already on the list." |
| Removed | StatusBanner "Removed {name}." with "Undo" |
| Recipe's items removed | StatusBanner "Removed {n} items for {recipe}." ("1 item") with "Undo" |
| Loading failed | Callout warn "Couldn't load the list. Check your connection and try again." · soft button "Try again" |
| Offline | the offline StatusBanner, worded for the list: "You're offline. Ticks are saved when you're back online."; ticking still works (see Ticking on a bad connection); adding, the "…" button, the row menu, "Clear done" and "Clear all" are off; the Grocery settings sheet opens but its choices are off; the recipe card still opens the recipe, and its menu opens, but "Save" and "Remove its items" are off |

## Interactions
Tick: optimistic and realtime. A row's vertical "…" (or long-press, swipe, right-click) → the row menu. Add merges with an existing item, with StatusBanner "Already on the list. Updated to {total}." The amount can come first or last: "2 lemons", "Lemon 12", "Gruyere 120g", "heavy cream 240 ml" (a number inside a name, "Size 4 nappies", stays part of it).

## Row menu (spec 020, not drawn)
A BottomSheet "Edit item" (close label "Close") that opens straight on the edit field: TextField "Item" with hint "An amount and a name, e.g. 2 lemons or 100 g Gruyère", starting from "{amount} {name}". Below it, one ListGroup with "Move to…" (chevron, after the current aisle's name) and "Store size" (spec 021); then, apart from them, a red danger Button "Remove" (trash icon, full width). Footer "Cancel" · "Save". The row's screen-reader actions are "Edit" (opens this sheet), "Move to…" and "Remove"; right-click or the keyboard's menu key also opens it on the web.
- **Move to…:** sheet title "Move to…", lead "{name} will go here from now on, for your family."; one radio row per aisle in the fixed order, the current one selected. Tapping one moves it and closes.
- **A row of several items** ticks, unticks and is removed as one ("Removed {name}." with Undo brings them all back). Edit starts from the total ("15 Apples") and saves it as one item: the first one, keeping its source; the others are cleared. When the amounts don't add up to one ("11 pieces + 600 g"), Edit changes only the first item and the others stay. The header count and "Clear all {n} items" count rows.
- **Merging** only joins my own item (or, from a recipe, that recipe's), still to buy, whose amount adds up; anything else of the same thing keeps its own item and shows in the same row. Either way, typing something already on the list shows StatusBanner "Already on the list. Updated to {row total}." Merging only joins an item still to buy whose amount adds up (both weights, volumes or counts, or pinches with pinches); otherwise the new item gets its own row.

## Recipe card menu (spec 022, redrawn by 052 FR-008: `OC-GroceryRecipeMenu`)
A standard BottomSheet, laid out like Edit item (close label "Close"):
1. **Header:** the recipe's photo, "{recipe}", "{k} items on the list".
2. **Servings:** section heading "Servings" and a Stepper (screen reader "Fewer servings" / "More servings", 1 to 16, or the stored servings if more, at most 50) with the hint "On the list for {n}", which becomes "Was {n}" once changed. Under it, muted 13/600: "Changes this recipe's items still to buy. Ticked items stay as they are."
3. **Remove its items:** a red text button with a trash icon.
4. **Footer, always shown:** "Cancel" (1 fr) · "Save" (2 fr). Save is disabled and reads "Save" until the number changes, then "Save for {n}".
- Saving multiplies the recipe's items still to buy by new ÷ old servings (counts round up, as when adding from a recipe), saves the servings for the family and closes. Ticked items are left as they are. If it fails: a warn toast "Couldn't update. Try again." over the sheet, which stays open (spec 053).
- "Remove its items" removes all the recipe's items, ticked or not, closes, and shows StatusBanner "Removed {n} items for {recipe}." with "Undo".
- The servings: "Add groceries" records them (8 after a scale by an ingredient to 7½). Adding the recipe again while it still has items on the list adds them up (4, then 2 more, is 6); once its items are gone, the next add starts again.
- There's no "Open recipe" here: the card's body opens the recipe.

## Store sizes (spec 021)
- **What to buy:** one pack is its label ("1 pint carton", "20 cl"; "1 dozen" when the label has no number); several of one pack "2 × 20 cl"; mixed packs joined with " + " ("50 cl + 20 cl"); sold one by one, in pieces ("Lemon: 2 pieces", "Pumpkin: 1 piece (need 1 kg)"); sold by weight "1 kg loose" (in lb for US stores).
- **Same item from several rows** (two recipes): the first row still to buy carries what to buy for the total and "(need {total})"; the others show "{name}: {their amount}".
- **Grocery settings sheet:** BottomSheet "Grocery settings" (close label "Close"), laid out like the other sheets (Patterns.md › Bottom sheet, OC-Filters), with no card: a section heading "Where do you shop?" (16/900) with hint "So the list shows packs you can actually buy" (13/600 muted), a light SegmentedControl "US stores" | "European stores", and the example line "Recipe needs **300 ml cream** → **Buy 1 pint**" (EU "Buy 2 × 20 cl"; 14/700 muted, the result 14/900 olive-deep); then a boxed SettingRow "Round up to store sizes" / "Off: the list shows only what recipes need". Saved at once for the whole family; a failed change reverts with StatusBanner warn "Couldn't save. Try again." inside the sheet. These settings are only here (not in the Settings tab). Its button is the round settings IconButton at the title's right.
- **Edit › "Store size" (not drawn):** in the Edit item sheet, a ListRow "Store size" (chevron, the first pack's label for the family's store) after "Move to…", for catalog items only. It opens a BottomSheet "Store size", lead "What {name} comes in where you shop. Saved for your family."; TextField "Pack size", hint "One pack, e.g. 250 g, 20 cl or 6", starting empty (or from the family's own size); footer "Cancel" · "Save". When the family has its own size, a link "Use the usual sizes" puts the catalog's back. Can't read it → TextField warning "Type one amount, like 250 g or 1 l.". The size replaces the catalog's packs for this family, for both stores (spec 031).

## Changelog
- 2026-11-05 (050 FR-007): the Add row pinned under the status bar; "Grocery settings" moves to the title's right as a round IconButton.
- 2026-11-12 (051 FR-009): the row source line shows the recipes' detail ("In recipe: {detail}", "In recipes: …"), "Added by {member}", never "via". The recipe card is unchanged.
- 2026-11-12 (052 FR-004–FR-008): rows with no pack known show the amount in store units; the recipe card's body opens the recipe and its "…" opens the menu; "Clear done" and "Clear all" (red outline) at the same size; the recipe card menu redrawn (`OC-GroceryRecipeMenu`) with Cancel and Save from the start, without "Open recipe". `OC-GroceriesEU` added.
- 2026-11-25: a recipe being added from Add to groceries shows at the top: its card (no "…") with "Adding {n} items…" and up to 3 skeleton rows (`ListRowSkeleton`), until its items are in. The empty state waits for it.

- 2026-12-16 (105): below 600, "Back to Lists" above the title (Groceries opens from Lists there); from 960 it also opens beside the Lists column.
## Ticking on a bad connection

A tick shows at once and stays, as if you were the only one shopping: it is saved in the background, again and again while the connection is bad or missing, and kept on the phone until it is (closing the app doesn't lose it; a tick never saved within a day is dropped). Nothing loaded meanwhile (a refetch, a live change) unticks it. It gives way only to someone else's change to that item made after the tap, or when the save is refused (the item was removed, the family is read-only): then the row shows the list as it is, with "Couldn't update. Try again." for a refusal. Code: `apps/app/lib/grocery-ticks.ts`.
