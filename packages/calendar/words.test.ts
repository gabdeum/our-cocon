import { afterEach, describe, expect, it } from 'vitest';
import { dateLabel, dayTitles, formatTime, monthTitles, weekTitles } from './labels';
import { calendarWordsByLanguage, setCalendarWords } from './words';

// Spec 076 FR-008/009: dates in each language's order, times with its AM/PM.

afterEach(() => setCalendarWords(calendarWordsByLanguage.en));
const today = '2026-11-28';

describe('French', () => {
  it('puts the day before the month, in lowercase, with "1er"', () => {
    setCalendarWords(calendarWordsByLanguage.fr);
    expect(dayTitles('2026-11-01', today)[0]).toBe('dimanche 1er novembre');
    expect(dateLabel('2026-11-28')).toBe('sam. 28 nov');
    expect(weekTitles('2026-11-22', '2026-11-28', today)[0]).toBe('22 – 28 novembre');
    expect(weekTitles('2026-11-29', '2026-12-05', today)[0]).toBe('29 novembre – 5 décembre');
    expect(monthTitles(2027, 1, today)[0]).toBe('janvier 2027');
    expect(dayTitles('2027-01-04', today)[0]).toBe('lundi 4 janvier 2027');
  });
});

describe('Spanish', () => {
  it('writes "de" between day, month and year', () => {
    setCalendarWords(calendarWordsByLanguage.es);
    expect(dayTitles('2026-11-28', today)[0]).toBe('sábado, 28 de noviembre');
    expect(weekTitles('2026-11-22', '2026-11-28', today)[0]).toBe('22 – 28 de noviembre');
    expect(dayTitles('2027-01-04', today)[0]).toBe('lunes, 4 de enero de 2027');
    expect(formatTime('14:30', false)).toBe('2:30 p. m.');
  });
});

describe('English', () => {
  it('stays as drawn', () => {
    expect(dayTitles('2026-11-01', today)[0]).toBe('Sunday, November 1');
    expect(dateLabel('2026-11-28')).toBe('Sat, Nov 28');
    expect(formatTime('14:30', false)).toBe('2:30 PM');
  });
});

// Every word in every language, so a new language's file is checked line by line too.
describe('every language', () => {
  const sample = (lang: keyof typeof calendarWordsByLanguage, month: string, endMonth: string) => {
    const w = calendarWordsByLanguage[lang];
    const r = w.reminders;
    return [
      w.monthDay(month, 1), w.dayRange(month, 30, endMonth, 2), w.dayRange(month, 1, null, 3), w.yearSuffix(2027),
      w.list([]), w.list(['Mia']), w.list(['Mia', 'Léo', 'Eva']), w.takes('Eva', ['Mia', 'Léo']), w.drives('Eva'),
      r.minutes_15('Judo'), r.hour_before('Judo'), r.at('Judo', '14:30'), ...Object.values(r.inSlot).map((f) => f('Judo')),
      r.today('Judo'), r.tomorrow('Judo'),
    ];
  };

  it('English', () => {
    expect(sample('en', 'May', 'June')).toEqual([
      'May 1', 'May 30 – June 2', 'May 1 – 3', ', 2027', '', 'Mia', 'Mia, Léo and Eva', 'Eva takes Mia and Léo', 'Eva drives',
      'Judo in 15 minutes', 'Judo in 1 hour', 'Judo at 14:30', 'Judo early this morning', 'Judo this morning', 'Judo at lunch',
      'Judo this afternoon', 'Judo this evening', 'Today: Judo', 'Tomorrow: Judo',
    ]);
  });

  it('French', () => {
    expect(sample('fr', 'mai', 'juin')).toEqual([
      '1er mai', '30 mai – 2 juin', '1 – 3 mai', ' 2027', '', 'Mia', 'Mia, Léo et Eva', 'Eva emmène Mia et Léo', 'Eva conduit',
      'Judo dans 15 minutes', 'Judo dans 1 heure', 'Judo à 14:30', 'Judo tôt ce matin', 'Judo ce matin', 'Judo ce midi',
      'Judo cet après-midi', 'Judo ce soir', 'Aujourd’hui\u00a0: Judo', 'Demain\u00a0: Judo',
    ]);
  });

  it('Spanish', () => {
    expect(sample('es', 'mayo', 'junio')).toEqual([
      '1 de mayo', '30 de mayo – 2 de junio', '1 – 3 de mayo', ' de 2027', '', 'Mia', 'Mia, Léo y Eva', 'Eva lleva a Mia y Léo', 'Eva conduce',
      'Judo en 15 minutos', 'Judo en 1 hora', 'Judo a las 14:30', 'Judo esta madrugada', 'Judo esta mañana', 'Judo a mediodía',
      'Judo esta tarde', 'Judo esta noche', 'Hoy: Judo', 'Mañana: Judo',
    ]);
  });
});
