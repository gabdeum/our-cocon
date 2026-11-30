import type { Question } from './define';
import { t } from './text';

/**
 * Spec 081 FR-004: asked at the end of every check-in. The only question asked again and again,
 * and it doesn't count towards the 5-question limit.
 */
export const CLOSING_QUESTION: Question = {
  id: 'closing.v1.wish',
  type: 'long_text',
  prompt: t('Anything you wish Cocon could do?', 'Y a-t-il quelque chose que vous aimeriez que Cocon sache faire ?', '¿Hay algo que te gustaría que Cocon pudiera hacer?'),
  // Spec 082 (design/ui/feedback-surveys-ui.md § Question widgets).
  hint: t('Ideas, annoyances, anything. Optional.', 'Idées, agacements, tout ce qui vous vient. Facultatif.', 'Ideas, molestias, lo que sea. Opcional.'),
};
