import type { Module } from '../../src/tools.js';
import { NOTES_RULE } from '../notes.js';
import { addGiftsTool, getGiftsTool, removeGiftTool, tagGiftsTool, updateGiftTool } from './gifts.js';
import { createListTool, getListTool, listListsTool, updateListTool } from './lists.js';
import { addRecipesToListTool, removeRecipesFromListTool } from './recipes.js';
import { addTitlesTool, getTitlesTool, markWatchedTool, removeTitleTool } from './titles.js';

/** Spec 111: the family's lists (classic, gifts, movies & series; recipes, spec 114), with the same rules as the app. */
export const lists: Module = {
  name: 'lists',
  instructions:
    'Lists: the family’s classic lists (a note with checklists: packing, to-dos, ideas), wish lists (products to buy or be given; their items are "gifts" in the tools), movies & series lists and recipe lists (some of the family’s recipes), as the member sees them (their own Only me lists too). list_lists finds them; get_list, get_gifts and get_titles read one. create_list adds one (classic and for the family unless the member says otherwise), update_list renames one or changes a classic list’s note (add items, tick them, or rewrite it). add_gifts adds items to a wish list from shop links or names, many at once, with tags; tag_gifts categorises many items in one go; update_gift and remove_gift change one. Reuse a list’s tags before making new ones. add_titles adds movies and series from the film database (a title that matches several comes back to pick from); mark_watched logs a watch; remove_title takes one off. add_recipes_to_list and remove_recipes_from_list change which recipes are in a recipe list (get_list reads it); a recipe can be in several, and taking it out never deletes it. Recommending, comparing or rating items and films is yours to do from what the read tools return; put a summary in an item’s note when asked. Who took or chipped in on a gift is never shown. Everything you change shows in the app as done by the member via you, and they can undo it. ' +
    NOTES_RULE,
  tools: [listListsTool, getListTool, createListTool, updateListTool, getGiftsTool, addGiftsTool, updateGiftTool, tagGiftsTool, removeGiftTool, getTitlesTool, addTitlesTool, markWatchedTool, removeTitleTool, addRecipesToListTool, removeRecipesFromListTool],
};
