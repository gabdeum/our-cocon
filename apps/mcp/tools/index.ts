import type { Module } from '../src/tools.js';
import { calendar } from './calendar/index.js';
import { groceries } from './groceries/index.js';
import { lists } from './lists/index.js';
import { recipes } from './recipes/index.js';
import { reminders } from './reminders/index.js';

/**
 * Every module's tools, in the order assistants see them. A new module (groceries, calendar, …)
 * is a folder in tools/ exporting a Module, added here.
 */
export const modules: readonly Module[] = [recipes, groceries, calendar, reminders, lists];
