/** Spec 098 (build plan Q9): the feed's own words, in the calendar owner's language. Plan titles and notes are never translated. */
export interface FeedWords {
  /** X-WR-CALDESC, before " — <link to the Cocon calendar>". */
  plansFrom: string;
  /** Starts each Plan's description, before its link. */
  openIn: string;
}

export const en: FeedWords = {
  plansFrom: 'Plans from Our Cocon',
  openIn: 'Open in Cocon:',
};
