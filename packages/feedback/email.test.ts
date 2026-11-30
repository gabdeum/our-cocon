// Spec 083 FR-001: the check-in email, in each language, from a check-in's snapshot.
import { describe, expect, it } from 'vitest';
import { checkinEmail, lastDay } from './email';
import { FEEDBACK_MODULES } from './registry';
import { buildSnapshot } from './select';

const snapshot = buildSnapshot(
  [
    { feature: 'cooking_mode', scenario: 'heavy', version: 1, activeDays: 6 },
    { feature: 'groceries', scenario: 'light', version: 1, activeDays: 2 },
  ],
  FEEDBACK_MODULES,
);
const count = snapshot.sets.reduce((n, s) => n + s.questions.length, 0);
const input = {
  name: 'Gabriel <b>',
  language: 'en' as const,
  snapshot,
  expiresAt: new Date('2026-12-07T08:00:00Z'),
  timeZone: 'Europe/Paris',
  link: 'https://app.ourcocon.com/checkin/abc?entry=email',
  unsubscribeLink: 'https://api.ourcocon.com/functions/v1/checkin-unsubscribe?t=tok',
};

describe('checkinEmail', () => {
  it('says what the design says, with the check-in and the unsubscribe links', () => {
    const e = checkinEmail(input);
    expect(e.subject).toBe('Got 1 minute? Tell us how Cocon is working for you');
    expect(e.html).toContain('Hi Gabriel &lt;b&gt;, your check-in is ready');
    expect(e.html).toContain(`${count} quick questions about cooking mode and groceries, the things your family used most these past 2 weeks.`);
    expect(e.html).toContain('href="https://app.ourcocon.com/checkin/abc?entry=email"');
    expect(e.html).toContain('Answer in the app');
    expect(e.html).toContain('Founders get +1 month free for each check-in.');
    expect(e.html).toContain("You&#39;ll also find it in your reminders on Home until Monday 7 December.");
    expect(e.html).toContain('href="https://api.ourcocon.com/functions/v1/checkin-unsubscribe?t=tok"');
    expect(e.html).toContain('Stop check-in emails');
    expect(e.text).toContain('Answer in the app: https://app.ourcocon.com/checkin/abc?entry=email');
    expect(e.text).toContain(input.unsubscribeLink);
  });

  it('only says "used most" when it is true', () => {
    const lapsed = buildSnapshot([{ feature: 'calendar', scenario: 'never_used', version: 1, activeDays: 0 }], FEEDBACK_MODULES);
    expect(checkinEmail({ ...input, snapshot: lapsed }).html).not.toContain('used most');
  });

  it('goes out in French and Spanish too', () => {
    expect(checkinEmail({ ...input, language: 'fr' }).subject).toMatch(/^Vous avez 1 minute/);
    expect(checkinEmail({ ...input, language: 'fr' }).html).toContain('lundi 7 décembre');
    expect(checkinEmail({ ...input, language: 'es' }).html).toContain('Responder en la app');
  });

  it('dates the last day in the household time zone', () => {
    expect(lastDay(new Date('2026-12-07T23:30:00Z'), 'Europe/Paris', 'en')).toBe('Tuesday 8 December');
  });
});
