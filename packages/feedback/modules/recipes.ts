import { defineFeedback } from '../define';
import { BRING_BACK, o, t, WHO } from '../text';

export default defineFeedback({
  feature: 'recipes',
  label: t('Recipes', 'Recettes', 'Recetas'),
  releasedAt: '2026-10-19',
  scenarios: {
    heavy: {
      version: 1,
      intro: t("You've used recipes on {activeDays} days lately.", 'Vous avez utilisé les recettes {activeDays} jours ces derniers temps.', 'Has usado las recetas {activeDays} días últimamente.'),
      questions: [
        {
          id: 'recipes.heavy.v1.source',
          type: 'single_choice',
          prompt: t('Where do most of the recipes you add come from?', 'D’où viennent la plupart des recettes que vous ajoutez ?', '¿De dónde vienen la mayoría de las recetas que añades?'),
          options: [
            o('websites', 'Websites and videos', 'Sites et vidéos', 'Webs y vídeos'),
            o('cookbooks', 'Cookbooks', 'Livres de cuisine', 'Libros de cocina'),
            o('family', 'Family recipes', 'Recettes de famille', 'Recetas de familia'),
            o('memory', 'From memory', 'De mémoire', 'De memoria'),
          ],
          other: true,
        },
        {
          id: 'recipes.heavy.v1.annoying',
          type: 'short_text',
          prompt: t("What's the most annoying part of adding a recipe?", 'Qu’est-ce qui est le plus pénible quand vous ajoutez une recette ?', '¿Qué es lo más molesto al añadir una receta?'),
        },
      ],
    },
    light: {
      version: 1,
      intro: t('You open recipes now and then.', 'Vous ouvrez les recettes de temps en temps.', 'Abres las recetas de vez en cuando.'),
      questions: [
        {
          id: 'recipes.light.v1.when',
          type: 'single_choice',
          prompt: t('When do you usually open a recipe in Cocon?', 'Quand ouvrez-vous le plus souvent une recette dans Cocon ?', '¿Cuándo sueles abrir una receta en Cocon?'),
          options: [
            o('planning', 'When planning meals', 'Pour prévoir les repas', 'Al planear las comidas'),
            o('shopping', 'When shopping', 'En faisant les courses', 'Al hacer la compra'),
            o('cooking', 'While cooking', 'En cuisinant', 'Mientras cocino'),
          ],
        },
        {
          id: 'recipes.light.v1.elsewhere',
          type: 'single_choice',
          prompt: t('Where do you still keep some of your recipes?', 'Où gardez-vous encore une partie de vos recettes ?', '¿Dónde sigues guardando algunas de tus recetas?'),
          options: [
            o('cookbooks', 'Cookbooks', 'Livres de cuisine', 'Libros de cocina'),
            o('paper', 'Handwritten notes or cards', 'Notes ou fiches écrites à la main', 'Notas o fichas a mano'),
            o('notes_app', 'A notes app', 'Une app de notes', 'Una app de notas'),
            o('websites', 'Bookmarked websites', 'Des sites en favoris', 'Webs guardadas'),
            o('nowhere', 'Nowhere else', 'Nulle part ailleurs', 'En ningún otro sitio'),
          ],
          other: true,
        },
      ],
    },
    lapsed: {
      version: 1,
      intro: t("You haven't opened recipes for a couple of weeks.", 'Vous n’avez pas ouvert les recettes depuis quelques semaines.', 'Hace un par de semanas que no abres las recetas.'),
      questions: [
        {
          id: 'recipes.lapsed.v1.reason',
          type: 'single_choice',
          prompt: t(
            'What made you go back to your old way of keeping recipes?',
            'Qu’est-ce qui vous a fait revenir à votre ancienne façon de garder vos recettes ?',
            '¿Qué te hizo volver a tu forma de siempre de guardar recetas?',
          ),
          options: [
            o('adding_slow', 'Adding recipes takes too long', 'Ajouter une recette prend trop de temps', 'Añadir recetas lleva demasiado tiempo'),
            o('habit', 'Old habits', 'Les vieilles habitudes', 'La costumbre'),
            o('family_elsewhere', 'The family uses something else', 'La famille utilise autre chose', 'La familia usa otra cosa'),
            o('not_cooking', "We haven't cooked much lately", 'Nous avons peu cuisiné ces temps-ci', 'Últimamente hemos cocinado poco'),
          ],
          other: true,
        },
        { id: 'recipes.lapsed.v1.bring_back', type: 'long_text', prompt: BRING_BACK },
      ],
    },
    never_used: {
      version: 1,
      intro: t("You haven't added a recipe yet.", 'Vous n’avez pas encore ajouté de recette.', 'Todavía no has añadido ninguna receta.'),
      questions: [
        {
          id: 'recipes.never_used.v1.where',
          type: 'single_choice',
          prompt: t("Where do your family's recipes live today?", 'Où sont les recettes de votre famille aujourd’hui ?', '¿Dónde están hoy las recetas de tu familia?'),
          options: [
            o('cookbooks', 'Cookbooks', 'Livres de cuisine', 'Libros de cocina'),
            o('paper', 'Handwritten notes or cards', 'Notes ou fiches écrites à la main', 'Notas o fichas a mano'),
            o('notes_app', 'A notes app', 'Une app de notes', 'Una app de notas'),
            o('websites', 'Websites and videos', 'Sites et vidéos', 'Webs y vídeos'),
            o('memory', "In someone's head", 'Dans la tête de quelqu’un', 'En la cabeza de alguien'),
          ],
          other: true,
        },
        {
          id: 'recipes.never_used.v1.who_cooks',
          type: 'single_choice',
          prompt: t('Who cooks most often at home?', 'Qui cuisine le plus souvent à la maison ?', '¿Quién cocina más a menudo en casa?'),
          options: WHO,
        },
      ],
    },
  },
});
