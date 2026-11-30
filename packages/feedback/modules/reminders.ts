import { defineFeedback } from '../define';
import { BRING_BACK, o, t } from '../text';

const howMany = t('Are notifications too many, too few, or right?', 'Les notifications sont-elles trop nombreuses, pas assez, ou comme il faut ?', '¿Las notificaciones son demasiadas, muy pocas o las justas?');
const howManyOptions = [
  o('too_many', 'Too many', 'Trop nombreuses', 'Demasiadas'),
  o('right', 'About right', 'Comme il faut', 'Las justas'),
  o('too_few', 'Too few', 'Pas assez', 'Muy pocas'),
];

export default defineFeedback({
  feature: 'reminders',
  label: t('Reminders', 'Rappels', 'Recordatorios'),
  releasedAt: '2026-11-16',
  scenarios: {
    heavy: {
      version: 1,
      intro: t("You've used reminders on {activeDays} days lately.", 'Vous avez utilisé les rappels {activeDays} jours ces derniers temps.', 'Has usado los recordatorios {activeDays} días últimamente.'),
      questions: [
        { id: 'reminders.heavy.v1.notifications', type: 'single_choice', prompt: howMany, options: howManyOptions },
        {
          id: 'reminders.heavy.v1.top_uses',
          type: 'top_n',
          prompt: t('What do you use reminders for most?', 'Pour quoi utilisez-vous le plus les rappels ?', '¿Para qué usas más los recordatorios?'),
          hint: t('Pick up to 2.', 'Choisissez-en 2 au plus.', 'Elige hasta 2.'),
          options: [
            o('chores', 'Chores', 'Tâches ménagères', 'Tareas de casa'),
            o('bills', 'Bills and paperwork', 'Factures et papiers', 'Facturas y papeleo'),
            o('kids', 'Kids and school', 'Enfants et école', 'Niños y colegio'),
            o('health', 'Health and medicine', 'Santé et médicaments', 'Salud y medicinas'),
            o('pets', 'Pets', 'Animaux', 'Mascotas'),
          ],
          max: 2,
        },
      ],
    },
    light: {
      version: 1,
      intro: t('You use reminders now and then.', 'Vous utilisez les rappels de temps en temps.', 'Usas los recordatorios de vez en cuando.'),
      questions: [
        {
          id: 'reminders.light.v1.assign',
          type: 'yes_no',
          prompt: t('Do you give reminders to others in the family?', 'Donnez-vous des rappels à d’autres membres de la famille ?', '¿Asignas recordatorios a otras personas de la familia?'),
        },
        { id: 'reminders.light.v1.notifications', type: 'single_choice', prompt: howMany, options: howManyOptions },
      ],
    },
    lapsed: {
      version: 1,
      intro: t("You haven't used reminders for a couple of weeks.", 'Vous n’avez pas utilisé les rappels depuis quelques semaines.', 'Hace un par de semanas que no usas los recordatorios.'),
      questions: [
        {
          id: 'reminders.lapsed.v1.reason',
          type: 'multi_choice',
          prompt: t('What made you stop using reminders?', 'Qu’est-ce qui vous a fait arrêter les rappels ?', '¿Qué hizo que dejaras de usar los recordatorios?'),
          options: [
            o('too_many', 'Too many notifications', 'Trop de notifications', 'Demasiadas notificaciones'),
            o('forgot_app', 'I forgot to check the app', 'J’oubliais de regarder l’app', 'Me olvidaba de mirar la app'),
            o('other_app', 'We use another app', 'Nous utilisons une autre app', 'Usamos otra app'),
            o('family_not_using', "The rest of the family didn't use it", 'Le reste de la famille ne s’en servait pas', 'El resto de la familia no los usaba'),
          ],
          other: true,
        },
        { id: 'reminders.lapsed.v1.bring_back', type: 'long_text', prompt: BRING_BACK },
      ],
    },
    never_used: {
      version: 1,
      intro: t("You haven't tried reminders yet.", 'Vous n’avez pas encore essayé les rappels.', 'Todavía no has probado los recordatorios.'),
      questions: [
        {
          id: 'reminders.never_used.v1.today',
          type: 'single_choice',
          prompt: t('How do you remember household tasks today?', 'Comment vous souvenez-vous des tâches de la maison aujourd’hui ?', '¿Cómo te acuerdas hoy de las tareas de casa?'),
          options: [
            o('memory', 'We just remember', 'Nous nous en souvenons, c’est tout', 'Simplemente nos acordamos'),
            o('notes', 'Notes or a whiteboard', 'Des notes ou un tableau', 'Notas o una pizarra'),
            o('phone_reminders', 'Phone reminders', 'Les rappels du téléphone', 'Los recordatorios del móvil'),
            o('other_app', 'Another app', 'Une autre app', 'Otra app'),
          ],
        },
        {
          id: 'reminders.never_used.v1.forget_most',
          type: 'short_text',
          prompt: t('Which household tasks do you forget most?', 'Quelles tâches de la maison oubliez-vous le plus ?', '¿Qué tareas de casa se te olvidan más?'),
        },
      ],
    },
  },
});
