import type { CheckinWords } from './words.en';

export const es: CheckinWords = {
  and: 'y',
  pushTitle: '¿Tienes 1 minuto?',
  pushBody: (features) => `La consulta de tu familia está lista: ${features}.`,
  followUpBody: 'Tu consulta se cierra en 4 días. Lleva unos 2 minutos.',
  emailSubject: '¿Tienes 1 minuto? Cuéntanos cómo te va con Cocon',
  emailHello: (name) => `Hola, ${name}: tu consulta está lista`,
  emailIntro: (count, features, usedMost) =>
    `${count} ${count === 1 ? 'pregunta rápida' : 'preguntas rápidas'} sobre ${features}${usedMost ? ', lo que más ha usado tu familia estas 2 últimas semanas' : ''}.`,
  emailButton: 'Responder en la app',
  emailFounders: 'Los fundadores tienen +1 mes gratis por cada consulta.',
  emailUntil: (date) => `También la encontrarás en tus recordatorios de Inicio hasta el ${date}.`,
  emailWhy: 'Recibes este correo porque tu familia está en el Círculo de fundadores.',
  emailStop: 'Dejar de recibir estos correos',
  emailStopNote: '(el recordatorio en la app se queda).',
};
