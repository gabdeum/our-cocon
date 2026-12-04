// Spec 082 FR-015, FR-016: the words of check-in pushes, one file per language (spec 076). The
// notifier has no app strings, so they live here, as `@cocon/reminders`' words.en.ts.
export interface CheckinWords {
  /** Joins two feature names: "Cooking mode and groceries". */
  and: string;
  pushTitle: string;
  pushBody: (features: string) => string;
  followUpBody: string;
  /** Spec 083: the check-in email (OC-CheckinEmail). */
  emailSubject: string;
  emailHello: (name: string) => string;
  /** "5 quick questions about cooking mode and groceries", plus why when they're the most used. */
  emailIntro: (count: number, features: string, usedMost: boolean) => string;
  emailButton: string;
  emailFounders: string;
  /** `date`: the check-in's last day, "Monday 7 December". */
  emailUntil: (date: string) => string;
  emailWhy: string;
  emailStop: string;
  emailStopNote: string;
  /** Spec 095 FR-015: the owner's email 5 days before the free time ends. `date`: "3 January". */
  trialSubject: (date: string, founders: boolean) => string;
  trialHello: (name: string) => string;
  trialTitle: (date: string, founders: boolean) => string;
  trialAfter: string;
  trialHow: string;
  trialButton: string;
  trialWhy: string;
}

export const en: CheckinWords = {
  and: 'and',
  pushTitle: 'Got 1 minute?',
  pushBody: (features) => `Your family check-in is ready: ${features}.`,
  followUpBody: 'Your check-in closes in 4 days. It takes about 2 minutes.',
  emailSubject: 'Got 1 minute? Tell us how Cocon is working for you',
  emailHello: (name) => `Hi ${name}, your check-in is ready`,
  emailIntro: (count, features, usedMost) =>
    `${count} quick ${count === 1 ? 'question' : 'questions'} about ${features}${usedMost ? ', the things your family used most these past 2 weeks' : ''}.`,
  emailButton: 'Answer in the app',
  emailFounders: 'Founders get +1 month free for each check-in.',
  emailUntil: (date) => `You'll also find it in your reminders on Home until ${date}.`,
  emailWhy: "You get this because your family is in the Founders' circle.",
  emailStop: 'Stop check-in emails',
  emailStopNote: '(the reminder in the app stays).',
  trialSubject: (date, founders) => `Your Cocon's free ${founders ? 'time' : 'month'} ends on ${date}`,
  trialHello: (name) => `Hi ${name},`,
  trialTitle: (date, founders) => `Your free ${founders ? 'time' : 'month'} ends on ${date}`,
  trialAfter: 'After that, everyone in your family still sees everything in your Cocon, and nothing is deleted. Adding or changing things will need a subscription.',
  trialHow: 'One person subscribes for the whole family, in the Our Cocon iPhone app: Menu › Plan › Subscribe.',
  trialButton: 'Open Our Cocon',
  trialWhy: 'You get this once, because you made this Cocon.',
};
