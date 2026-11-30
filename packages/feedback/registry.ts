import type { FeedbackModule } from './define';
import assistant from './modules/assistant';
import calendar from './modules/calendar';
import cookingMode from './modules/cooking-mode';
import groceries from './modules/groceries';
import recipes from './modules/recipes';
import reminders from './modules/reminders';

/** Spec 081 FR-003: every feature's check-in questions. A new feature's module is added here (registry.test.ts checks). */
export const FEEDBACK_MODULES: readonly FeedbackModule[] = [recipes, groceries, cookingMode, calendar, reminders, assistant];
