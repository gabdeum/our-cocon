import { en, type FeedWords } from './words.en';
import { es } from './words.es';
import { fr } from './words.fr';

/** Spec 076: the feed's words in every language the app speaks. */
export const feedWordsByLanguage = { en, fr, es } as const satisfies Record<string, FeedWords>;

export type FeedLanguage = keyof typeof feedWordsByLanguage;
export type { FeedWords };
