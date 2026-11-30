import { defineFeedback } from '../define';
import { BRING_BACK, o, t, USEFUL } from '../text';

const timers = t('How useful are the timers while you cook?', 'Les minuteurs vous sont-ils utiles en cuisinant ?', '¿Qué tan útiles te son los temporizadores mientras cocinas?');

export default defineFeedback({
  feature: 'cooking_mode',
  label: t('Cooking mode', 'Mode cuisine', 'Modo cocina'),
  releasedAt: '2026-10-20',
  scenarios: {
    heavy: {
      version: 1,
      intro: t("You've used cooking mode on {activeDays} days lately.", 'Vous avez utilisé le mode cuisine {activeDays} jours ces derniers temps.', 'Has usado el modo cocina {activeDays} días últimamente.'),
      questions: [
        { id: 'cooking_mode.heavy.v1.timers', type: 'rating_5', prompt: timers, options: USEFUL },
        {
          id: 'cooking_mode.heavy.v1.screen_on',
          type: 'yes_no',
          prompt: t('Does the screen stay on when you need it?', 'L’écran reste-t-il allumé quand vous en avez besoin ?', '¿La pantalla se mantiene encendida cuando la necesitas?'),
        },
        {
          id: 'cooking_mode.heavy.v1.better',
          type: 'short_text',
          prompt: t('What would make cooking mode better?', 'Qu’est-ce qui améliorerait le mode cuisine ?', '¿Qué mejoraría el modo cocina?'),
        },
      ],
    },
    light: {
      version: 1,
      intro: t('You use cooking mode now and then.', 'Vous utilisez le mode cuisine de temps en temps.', 'Usas el modo cocina de vez en cuando.'),
      questions: [
        {
          id: 'cooking_mode.light.v1.when',
          type: 'single_choice',
          prompt: t('When do you use cooking mode?', 'Quand utilisez-vous le mode cuisine ?', '¿Cuándo usas el modo cocina?'),
          options: [
            o('new_recipes', 'For new recipes', 'Pour les nouvelles recettes', 'Para recetas nuevas'),
            o('long_recipes', 'For long recipes', 'Pour les recettes longues', 'Para recetas largas'),
            o('always', 'Every time I cook', 'Chaque fois que je cuisine', 'Cada vez que cocino'),
          ],
        },
        { id: 'cooking_mode.light.v1.timers', type: 'rating_5', prompt: timers, options: USEFUL },
      ],
    },
    lapsed: {
      version: 1,
      intro: t("You haven't used cooking mode for a couple of weeks.", 'Vous n’avez pas utilisé le mode cuisine depuis quelques semaines.', 'Hace un par de semanas que no usas el modo cocina.'),
      questions: [
        {
          id: 'cooking_mode.lapsed.v1.left',
          type: 'multi_choice',
          prompt: t('What made you leave cooking mode mid-recipe?', 'Qu’est-ce qui vous a fait quitter le mode cuisine en pleine recette ?', '¿Qué hizo que salieras del modo cocina a mitad de receta?'),
          options: [
            o('screen_off', 'The screen turned off', 'L’écran s’est éteint', 'La pantalla se apagó'),
            o('hard_to_read', 'Hard to read from a distance', 'Difficile à lire de loin', 'Difícil de leer de lejos'),
            o('messy_hands', 'Hard to tap with messy hands', 'Difficile à toucher avec les mains sales', 'Difícil de tocar con las manos sucias'),
            o('knew_recipe', 'I knew the recipe already', 'Je connaissais déjà la recette', 'Ya me sabía la receta'),
          ],
          other: true,
        },
        { id: 'cooking_mode.lapsed.v1.bring_back', type: 'long_text', prompt: BRING_BACK },
      ],
    },
    never_used: {
      version: 1,
      intro: t("You haven't tried cooking mode yet.", 'Vous n’avez pas encore essayé le mode cuisine.', 'Todavía no has probado el modo cocina.'),
      questions: [
        {
          id: 'cooking_mode.never_used.v1.knew',
          type: 'yes_no',
          prompt: t('Did you know recipes have a step-by-step cooking mode?', 'Saviez-vous que les recettes ont un mode cuisine pas à pas ?', '¿Sabías que las recetas tienen un modo cocina paso a paso?'),
        },
        {
          id: 'cooking_mode.never_used.v1.follow',
          type: 'single_choice',
          prompt: t('How do you follow a recipe while you cook?', 'Comment suivez-vous une recette en cuisinant ?', '¿Cómo sigues una receta mientras cocinas?'),
          options: [
            o('phone', 'On a phone or tablet', 'Sur un téléphone ou une tablette', 'En el móvil o la tableta'),
            o('paper', 'On paper or in a book', 'Sur papier ou dans un livre', 'En papel o en un libro'),
            o('memory', 'From memory', 'De mémoire', 'De memoria'),
          ],
        },
      ],
    },
  },
});
