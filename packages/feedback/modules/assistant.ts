import { defineFeedback } from '../define';
import { AMOUNT, o, t } from '../text';

const gotWrong = t('What did the assistant get wrong?', 'Qu’est-ce que l’assistant a mal fait ?', '¿Qué hizo mal el asistente?');

export default defineFeedback({
  feature: 'assistant',
  label: t('AI assistant', 'Assistant IA', 'Asistente de IA'),
  releasedAt: '2026-10-22',
  scenarios: {
    heavy: {
      version: 1,
      intro: t("You've used an assistant with Cocon on {activeDays} days lately.", 'Vous avez utilisé un assistant avec Cocon {activeDays} jours ces derniers temps.', 'Has usado un asistente con Cocon {activeDays} días últimamente.'),
      questions: [
        {
          id: 'assistant.heavy.v1.which',
          type: 'multi_choice',
          prompt: t('Which assistants do you use with Cocon?', 'Quels assistants utilisez-vous avec Cocon ?', '¿Qué asistentes usas con Cocon?'),
          options: [o('chatgpt', 'ChatGPT', 'ChatGPT', 'ChatGPT'), o('claude', 'Claude', 'Claude', 'Claude'), o('gemini', 'Gemini', 'Gemini', 'Gemini')],
          other: true,
        },
        {
          id: 'assistant.heavy.v1.ask_most',
          type: 'short_text',
          prompt: t('What do you ask your assistant to do in Cocon most?', 'Que demandez-vous le plus souvent à votre assistant de faire dans Cocon ?', '¿Qué es lo que más le pides a tu asistente en Cocon?'),
        },
      ],
    },
    light: {
      version: 1,
      intro: t('You use an assistant with Cocon now and then.', 'Vous utilisez un assistant avec Cocon de temps en temps.', 'Usas un asistente con Cocon de vez en cuando.'),
      questions: [
        {
          id: 'assistant.light.v1.trust',
          type: 'rating_5',
          prompt: t('How much do you trust it to change things for you?', 'À quel point lui faites-vous confiance pour faire des changements à votre place ?', '¿Cuánto confías en que haga cambios por ti?'),
          options: AMOUNT,
        },
        { id: 'assistant.light.v1.got_wrong', type: 'long_text', prompt: gotWrong },
      ],
    },
    lapsed: {
      version: 1,
      intro: t("You haven't used an assistant with Cocon for a couple of weeks.", 'Vous n’avez pas utilisé d’assistant avec Cocon depuis quelques semaines.', 'Hace un par de semanas que no usas un asistente con Cocon.'),
      questions: [
        {
          id: 'assistant.lapsed.v1.reason',
          type: 'multi_choice',
          prompt: t('What made you stop?', 'Qu’est-ce qui vous a fait arrêter ?', '¿Qué hizo que lo dejaras?'),
          options: [
            o('mistakes', 'It made mistakes', 'Il faisait des erreurs', 'Cometía errores'),
            o('app_faster', 'The app is faster', 'L’app est plus rapide', 'La app es más rápida'),
            o('setup', 'Connecting it was hard', 'Le connecter était compliqué', 'Conectarlo fue difícil'),
            o('forgot', 'I forgot I could', 'J’ai oublié que c’était possible', 'Se me olvidó que podía'),
          ],
          other: true,
        },
        { id: 'assistant.lapsed.v1.got_wrong', type: 'long_text', prompt: gotWrong },
      ],
    },
    never_used: {
      version: 1,
      intro: t("You haven't connected an assistant to Cocon yet.", 'Vous n’avez pas encore connecté d’assistant à Cocon.', 'Todavía no has conectado un asistente a Cocon.'),
      questions: [
        {
          id: 'assistant.never_used.v1.which',
          type: 'multi_choice',
          prompt: t('Do you use ChatGPT, Claude or Gemini at home?', 'Utilisez-vous ChatGPT, Claude ou Gemini à la maison ?', '¿Usas ChatGPT, Claude o Gemini en casa?'),
          options: [
            o('chatgpt', 'ChatGPT', 'ChatGPT', 'ChatGPT'),
            o('claude', 'Claude', 'Claude', 'Claude'),
            o('gemini', 'Gemini', 'Gemini', 'Gemini'),
            o('none', 'None of them', 'Aucun', 'Ninguno'),
          ],
        },
        {
          id: 'assistant.never_used.v1.would_ask',
          type: 'short_text',
          prompt: t('What would you like an assistant to do in Cocon for you?', 'Qu’aimeriez-vous qu’un assistant fasse pour vous dans Cocon ?', '¿Qué te gustaría que un asistente hiciera por ti en Cocon?'),
        },
      ],
    },
  },
});
