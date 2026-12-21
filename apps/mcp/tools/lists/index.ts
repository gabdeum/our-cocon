import type { Module } from '../../src/tools.js';
import { NOTES_RULE } from '../notes.js';
import { addGiftsTool, getGiftsTool, removeGiftTool, updateGiftTool } from './gifts.js';
import { createListTool, getListTool, listListsTool, updateListTool } from './lists.js';
import { addTitlesTool, getTitlesTool, markWatchedTool, removeTitleTool } from './titles.js';

/** Spec 111: the family's lists (classic, gifts, movies & series), with the same rules as the app. */
export const lists: Module = {
  name: 'lists',
  instructions:
    'Lists: the family’s classic lists (a note with checklists: packing, to-dos, ideas), gift lists and movies & series lists, as the member sees them (their own Only me lists too). list_lists finds them; get_list, get_gifts and get_titles read one. create_list adds one (classic and for the family unless the member says otherwise), update_list renames one or changes a classic list’s note (add items, tick them, or rewrite it). add_gifts adds gifts from shop links or names, many at once; update_gift and remove_gift change one. add_titles adds movies and series from the film database (a title that matches several comes back to pick from); mark_watched logs a watch; remove_title takes one off. Recommending, comparing or rating gifts and films is yours to do from what the read tools return; put a summary in a gift’s note when asked. Who took or chipped in on a gift is never shown. Everything you change shows in the app as done by the member via you, and they can undo it. ' +
    NOTES_RULE,
  tools: [listListsTool, getListTool, createListTool, updateListTool, getGiftsTool, addGiftsTool, updateGiftTool, removeGiftTool, getTitlesTool, addTitlesTool, markWatchedTool, removeTitleTool],
};
