import type { CheckinWords } from './words.en';

export const fr: CheckinWords = {
  and: 'et',
  pushTitle: 'Vous avez 1 minute ?',
  pushBody: (features) => `Le point de votre famille est prêt : ${features}.`,
  followUpBody: 'Votre point se termine dans 4 jours. Il prend environ 2 minutes.',
};
