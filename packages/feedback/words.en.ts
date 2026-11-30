// Spec 082 FR-015, FR-016: the words of check-in pushes, one file per language (spec 076). The
// notifier has no app strings, so they live here, as `@cocon/reminders`' words.en.ts.
export interface CheckinWords {
  /** Joins two feature names: "Cooking mode and groceries". */
  and: string;
  pushTitle: string;
  pushBody: (features: string) => string;
  followUpBody: string;
}

export const en: CheckinWords = {
  and: 'and',
  pushTitle: 'Got 1 minute?',
  pushBody: (features) => `Your family check-in is ready: ${features}.`,
  followUpBody: 'Your check-in closes in 4 days. It takes about 2 minutes.',
};
