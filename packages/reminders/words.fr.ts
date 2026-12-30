import type { ReminderWords } from './words.en';

/** Spec 076: reminder notifications in French. */
export const fr: ReminderWords = {
  before: (title) => `Dans 1 heure : ${title}`,
  dueTimed: (title) => `Maintenant : ${title}`,
  dueDay: (title) => `Aujourd’hui : ${title}`,
  nudge: (title) => `Toujours à faire : ${title}`,
  dueAt: (time) => `À faire à ${time}`,
  everyHour: 'Rappel toutes les heures jusqu’à ce que ce soit fait.',
  dueNow: 'À faire maintenant',
  dueToday: 'À faire aujourd’hui',
  hoursLate: (time, hours) => `Prévu à ${time} · ${hours} ${hours <= 1 ? 'heure' : 'heures'} de retard`,
  wasDue: (day) => `Prévu ${day}`,
  yesterday: 'hier',
  forName: (name) => `pour ${name}`,
  everyone: 'tout le monde',
  summary: (todos, plans) =>
    [todos ? `${todos} ${todos <= 1 ? 'tâche' : 'tâches'}` : '', plans ? `${plans} ${plans <= 1 ? 'activité' : 'activités'}` : ''].filter(Boolean).join(' et '),
  more: (n) => `+${n} autre${n > 1 ? 's' : ''}`,
  // No verb: a maker is "Les Martin" as often as "Eva".
  listNews: (maker, type, names, more) => {
    const n = names.length + more;
    if (n === 1) return `${maker} : ${{ recipe: 'nouvelle recette', movie: 'nouveau titre', gift: 'nouvel article' }[type]}, ${names[0]}`;
    const what = { recipe: 'nouvelles recettes', movie: 'nouveaux titres', gift: 'nouveaux articles' }[type];
    return `${maker} : ${n} ${what}, ${more > 0 ? `${names.join(', ')} et ${more} autre${more > 1 ? 's' : ''}` : names.join(' et ')}`;
  },
};
