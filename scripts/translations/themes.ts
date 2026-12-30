// Spec 077 FR-002: the themes the page groups the app's strings into.

/** The app's top-level keys by theme (FR-002). A new key without one fails `translations.test.ts`. */
export const THEMES: Record<string, readonly string[]> = {
  'Getting started': ['app', 'welcome', 'onboarding', 'join', 'oauthConsent'],
  'Home & activity': ['home', 'calCard', 'activity'],
  Recipes: ['recipes', 'filters', 'moreRecipes', 'recipePage', 'scaleSheet', 'convertSheet', 'recipeForm', 'deleteRecipe', 'recipeSettings', 'cuisines', 'recipe', 'cupsOf'],
  'Cooking & timers': ['cook', 'cookDone', 'timers', 'timerPill', 'timersScreen', 'liveTimer'],
  Groceries: ['groceries', 'addGroceries', 'aisles'],
  Lists: ['lists', 'listShare', 'sharedList', 'giftGuest'],
  Calendar: ['calendar', 'travel'],
  Reminders: ['reminders'],
  Notes: ['notes'],
  Settings: ['menu', 'settings', 'connectedCalendars', 'recentlyDeleted', 'help'],
  Sharing: ['share', 'sharedView', 'groceryShare', 'sharedGroceries'],
  'AI assistants': ['aiConnections', 'assistants'],
  Notifications: ['notifications'],
  "Founders' circle": ['founders', 'checkin', 'adminCheckins'],
  'Plan & subscription': ['plan', 'paywall', 'planBanner', 'adminFreePlans'],
  'Dates & units': ['time', 'months', 'monthsShort', 'unitShort', 'unitLong'],
  General: ['tabBar', 'sheets', 'toast', 'sync', 'debug'],
};
