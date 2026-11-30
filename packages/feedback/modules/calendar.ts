import { defineFeedback } from '../define';
import { BRING_BACK, o, t, WHO } from '../text';

const calendars = [
  o('google', 'Google Calendar', 'Google Agenda', 'Google Calendar'),
  o('apple', 'Apple Calendar', 'Calendrier Apple', 'Calendario de Apple'),
  o('outlook', 'Outlook', 'Outlook', 'Outlook'),
  o('paper', 'A paper calendar', 'Un calendrier papier', 'Un calendario de papel'),
];

export default defineFeedback({
  feature: 'calendar',
  label: t('Calendar', 'Calendrier', 'Calendario'),
  releasedAt: '2026-10-27',
  scenarios: {
    heavy: {
      version: 1,
      intro: t("You've used the calendar on {activeDays} days lately.", 'Vous avez utilisé le calendrier {activeDays} jours ces derniers temps.', 'Has usado el calendario {activeDays} días últimamente.'),
      questions: [
        {
          id: 'calendar.heavy.v1.who_adds',
          type: 'single_choice',
          prompt: t('Who adds most of the events?', 'Qui ajoute la plupart des événements ?', '¿Quién añade la mayoría de los eventos?'),
          options: WHO,
        },
        {
          id: 'calendar.heavy.v1.view',
          type: 'single_choice',
          prompt: t('Which view do you use most?', 'Quelle vue utilisez-vous le plus ?', '¿Qué vista usas más?'),
          options: [
            o('month', 'Month', 'Mois', 'Mes'),
            o('week', 'Week', 'Semaine', 'Semana'),
            o('day', 'Day', 'Jour', 'Día'),
            o('agenda', 'Agenda', 'Agenda', 'Agenda'),
          ],
        },
        {
          id: 'calendar.heavy.v1.missing',
          type: 'long_text',
          prompt: t("What's missing for planning your week?", 'Que manque-t-il pour organiser votre semaine ?', '¿Qué falta para organizar tu semana?'),
        },
      ],
    },
    light: {
      version: 1,
      intro: t('You open the calendar now and then.', 'Vous ouvrez le calendrier de temps en temps.', 'Abres el calendario de vez en cuando.'),
      questions: [
        {
          id: 'calendar.light.v1.elsewhere',
          type: 'yes_no',
          prompt: t('Do some of your events live in another calendar?', 'Certains de vos événements sont-ils dans un autre calendrier ?', '¿Tienes algunos eventos en otro calendario?'),
        },
        {
          id: 'calendar.light.v1.which',
          type: 'single_choice',
          prompt: t('Which one?', 'Lequel ?', '¿Cuál?'),
          options: calendars,
          other: true,
          showIf: { questionId: 'calendar.light.v1.elsewhere', equals: true },
        },
      ],
    },
    lapsed: {
      version: 1,
      intro: t("You haven't opened the calendar for a couple of weeks.", 'Vous n’avez pas ouvert le calendrier depuis quelques semaines.', 'Hace un par de semanas que no abres el calendario.'),
      questions: [
        {
          id: 'calendar.lapsed.v1.elsewhere',
          type: 'yes_no',
          prompt: t('Is it because your events live in another calendar?', 'Est-ce parce que vos événements sont dans un autre calendrier ?', '¿Es porque tus eventos están en otro calendario?'),
        },
        {
          id: 'calendar.lapsed.v1.which',
          type: 'single_choice',
          prompt: t('Which one?', 'Lequel ?', '¿Cuál?'),
          options: calendars,
          other: true,
          showIf: { questionId: 'calendar.lapsed.v1.elsewhere', equals: true },
        },
        { id: 'calendar.lapsed.v1.bring_back', type: 'long_text', prompt: BRING_BACK },
      ],
    },
    never_used: {
      version: 1,
      intro: t("You haven't tried the calendar yet.", 'Vous n’avez pas encore essayé le calendrier.', 'Todavía no has probado el calendario.'),
      questions: [
        {
          id: 'calendar.never_used.v1.which',
          type: 'single_choice',
          prompt: t('Which calendar does your family use today?', 'Quel calendrier votre famille utilise-t-elle aujourd’hui ?', '¿Qué calendario usa hoy tu familia?'),
          options: [...calendars, o('none', "We don't use one", 'Aucun', 'Ninguno')],
          other: true,
        },
        {
          id: 'calendar.never_used.v1.hardest',
          type: 'short_text',
          prompt: t("What's hardest to keep track of as a family?", 'Qu’est-ce qui est le plus dur à suivre en famille ?', '¿Qué es lo más difícil de seguir en familia?'),
        },
      ],
    },
  },
});
