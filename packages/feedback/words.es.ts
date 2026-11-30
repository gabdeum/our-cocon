import type { CheckinWords } from './words.en';

export const es: CheckinWords = {
  and: 'y',
  pushTitle: '¿Tienes 1 minuto?',
  pushBody: (features) => `La consulta de tu familia está lista: ${features}.`,
  followUpBody: 'Tu consulta se cierra en 4 días. Lleva unos 2 minutos.',
};
