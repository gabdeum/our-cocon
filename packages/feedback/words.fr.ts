import type { CheckinWords } from './words.en';

export const fr: CheckinWords = {
  and: 'et',
  pushTitle: 'Vous avez 1 minute ?',
  pushBody: (features) => `Le point de votre famille est prêt : ${features}.`,
  followUpBody: 'Votre point se termine dans 4 jours. Il prend environ 2 minutes.',
  emailSubject: 'Vous avez 1 minute ? Dites-nous comment Cocon vous aide',
  emailHello: (name) => `Bonjour ${name}, votre point est prêt`,
  emailIntro: (count, features, usedMost) =>
    `${count} ${count === 1 ? 'question rapide' : 'questions rapides'} sur ${features}${usedMost ? ', ce que votre famille a le plus utilisé ces 2 dernières semaines' : ''}.`,
  emailButton: 'Répondre dans l’app',
  emailFounders: 'Les fondateurs ont +1 mois gratuit pour chaque point.',
  emailUntil: (date) => `Vous le retrouverez aussi dans vos rappels sur l’Accueil jusqu’au ${date}.`,
  emailWhy: 'Vous recevez ce message car votre famille fait partie du Cercle des fondateurs.',
  emailStop: 'Ne plus recevoir ces e-mails',
  emailStopNote: '(le rappel dans l’app reste).',
};
