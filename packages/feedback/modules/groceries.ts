import { defineFeedback } from '../define';
import { BRING_BACK, MATCH, o, t, WHO } from '../text';

export default defineFeedback({
  feature: 'groceries',
  label: t('Groceries', 'Courses', 'Compra'),
  releasedAt: '2026-10-21',
  scenarios: {
    heavy: {
      version: 1,
      intro: t("You've used the grocery list on {activeDays} days lately.", 'Vous avez utilisé la liste de courses {activeDays} jours ces derniers temps.', 'Has usado la lista de la compra {activeDays} días últimamente.'),
      questions: [
        {
          id: 'groceries.heavy.v1.aisle_order',
          type: 'rating_5',
          prompt: t('Does the aisle order match your store?', 'L’ordre des rayons correspond-il à votre magasin ?', '¿El orden de los pasillos coincide con tu tienda?'),
          options: MATCH,
        },
        {
          id: 'groceries.heavy.v1.who_shops',
          type: 'single_choice',
          prompt: t('Who does most of the shopping?', 'Qui fait le plus souvent les courses ?', '¿Quién hace la compra la mayoría de las veces?'),
          options: WHO,
        },
        {
          id: 'groceries.heavy.v1.missing',
          type: 'short_text',
          prompt: t('What would make the list easier in the store?', 'Qu’est-ce qui rendrait la liste plus pratique en magasin ?', '¿Qué haría la lista más cómoda en la tienda?'),
        },
      ],
    },
    light: {
      version: 1,
      intro: t('You use the grocery list now and then.', 'Vous utilisez la liste de courses de temps en temps.', 'Usas la lista de la compra de vez en cuando.'),
      questions: [
        {
          id: 'groceries.light.v1.other_app',
          type: 'single_choice',
          prompt: t('Who in the family still uses another list app?', 'Qui, dans la famille, utilise encore une autre app de liste ?', '¿Quién en la familia sigue usando otra app de listas?'),
          options: [
            o('nobody', 'Nobody', 'Personne', 'Nadie'),
            o('some', 'Some of us', 'Certains d’entre nous', 'Algunos de nosotros'),
            o('most', 'Most of us', 'La plupart d’entre nous', 'La mayoría de nosotros'),
          ],
        },
        {
          id: 'groceries.light.v1.when_add',
          type: 'single_choice',
          prompt: t('When do you add things to the list?', 'Quand ajoutez-vous des articles à la liste ?', '¿Cuándo añades cosas a la lista?'),
          options: [
            o('run_out', 'As soon as something runs out', 'Dès qu’il manque quelque chose', 'En cuanto se acaba algo'),
            o('before_shop', 'Right before shopping', 'Juste avant les courses', 'Justo antes de ir a comprar'),
            o('at_store', 'At the store', 'Au magasin', 'En la tienda'),
          ],
        },
      ],
    },
    lapsed: {
      version: 1,
      intro: t("You haven't used the grocery list for a couple of weeks.", 'Vous n’avez pas utilisé la liste de courses depuis quelques semaines.', 'Hace un par de semanas que no usas la lista de la compra.'),
      questions: [
        {
          id: 'groceries.lapsed.v1.reason',
          type: 'multi_choice',
          prompt: t('What made you stop using the grocery list?', 'Qu’est-ce qui vous a fait arrêter la liste de courses ?', '¿Qué hizo que dejaras de usar la lista de la compra?'),
          options: [
            o('other_app', 'We went back to another app', 'Nous sommes revenus à une autre app', 'Volvimos a otra app'),
            o('paper', 'Paper is quicker', 'Le papier est plus rapide', 'El papel es más rápido'),
            o('family_not_using', "The rest of the family didn't use it", 'Le reste de la famille ne l’utilisait pas', 'El resto de la familia no la usaba'),
            o('adding_slow', 'Adding items takes too long', 'Ajouter des articles prend trop de temps', 'Añadir cosas lleva demasiado tiempo'),
          ],
          other: true,
        },
        { id: 'groceries.lapsed.v1.bring_back', type: 'long_text', prompt: BRING_BACK },
      ],
    },
    never_used: {
      version: 1,
      intro: t("You haven't tried the grocery list yet.", 'Vous n’avez pas encore essayé la liste de courses.', 'Todavía no has probado la lista de la compra.'),
      questions: [
        {
          id: 'groceries.never_used.v1.share_now',
          type: 'single_choice',
          prompt: t('How does your family share the shopping list now?', 'Comment votre famille partage-t-elle la liste de courses aujourd’hui ?', '¿Cómo comparte hoy tu familia la lista de la compra?'),
          options: [
            o('paper', 'On paper', 'Sur papier', 'En papel'),
            o('messages', 'In text messages', 'Par messages', 'Por mensajes'),
            o('list_app', 'Another list app', 'Une autre app de liste', 'Otra app de listas'),
            o('dont_share', "We don't share one", 'Nous n’en partageons pas', 'No compartimos ninguna'),
          ],
          other: true,
        },
        {
          id: 'groceries.never_used.v1.who_shops',
          type: 'single_choice',
          prompt: t('Who does most of the shopping?', 'Qui fait le plus souvent les courses ?', '¿Quién hace la compra la mayoría de las veces?'),
          options: WHO,
        },
      ],
    },
  },
});
