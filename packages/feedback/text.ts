import type { Option, Text } from './define';

/** A text in English, French and Spanish (spec 076). */
export const t = (en: string, fr: string, es: string): Text => ({ en, fr, es });

/** A choice: a stable id, and its label in every language. */
export const o = (id: string, en: string, fr: string, es: string): Option => ({ id, label: t(en, fr, es) });

type Five = [Text, Text, Text, Text, Text];

/** The default rating labels, low to high (design/ui/feedback-surveys-ui.md § Starter questions). */
export const USEFUL: Five = [
  t('Not useful', 'Pas utile', 'No es útil'),
  t('A little useful', 'Un peu utile', 'Un poco útil'),
  t('Useful', 'Utile', 'Útil'),
  t('Very useful', 'Très utile', 'Muy útil'),
  t("Can't do without it", 'Indispensable', 'Imprescindible'),
];

/** For "how well does it match": not at all to exactly. */
export const MATCH: Five = [
  t('Not at all', 'Pas du tout', 'Para nada'),
  t('A little', 'Un peu', 'Un poco'),
  t('Partly', 'En partie', 'En parte'),
  t('Mostly', 'Presque', 'Casi'),
  t('Exactly', 'Exactement', 'Exactamente'),
];

/** For "how much": not at all to completely. */
export const AMOUNT: Five = [
  t('Not at all', 'Pas du tout', 'Nada'),
  t('A little', 'Un peu', 'Un poco'),
  t('Somewhat', 'Moyennement', 'Algo'),
  t('Mostly', 'Plutôt', 'Bastante'),
  t('Completely', 'Complètement', 'Totalmente'),
];

/** Who in the family does something. */
export const WHO = [
  o('one', 'Mostly one person', 'Surtout une personne', 'Sobre todo una persona'),
  o('two', 'Two of us share it', 'Deux d’entre nous', 'Dos de nosotros'),
  o('everyone', 'Everyone pitches in', 'Tout le monde s’y met', 'Todos colaboran'),
];

/** The open "what would bring you back" question for lapsed sets. */
export const BRING_BACK = t('What would make you come back to it?', 'Qu’est-ce qui vous donnerait envie d’y revenir ?', '¿Qué te haría volver a usarlo?');
