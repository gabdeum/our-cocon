// Spec 098: the .ics builder. Every output is parsed with ical.js (SC-005), and the repeat, moved
// and cancelled dates are expanded the way a calendar app would (SC-002, SC-003).
import ICAL from 'ical.js';
import { describe, expect, it } from 'vitest';
import type { OutgoingPlan, OutgoingPlanException } from '@cocon/schemas';
import { buildIcs, icsFileName, type IcsInput } from './ics';
import { en } from './words.en';
import { es } from './words.es';
import { fr } from './words.fr';

const APP = 'https://app.ourcocon.com';
const SWIM = '11111111-1111-4111-8111-111111111111';

function plan(fields: Partial<OutgoingPlan> = {}): OutgoingPlan {
  return {
    id: SWIM,
    title: 'Swim',
    location: null,
    notes: null,
    starts_on: '2027-03-06',
    ends_on: '2027-03-06',
    time_type: 'slot',
    slots: ['morning'],
    start_time: null,
    end_time: null,
    recurrence: null,
    created_at: '2026-12-01T10:00:00Z',
    updated_at: '2026-12-02T10:00:00Z',
    matches: true,
    exceptions: [],
    ...fields,
  };
}

const x = (occurrence_date: string, fields: Partial<OutgoingPlanException> = {}): OutgoingPlanException => ({
  occurrence_date,
  cancelled: false,
  override: null,
  matches: true,
  updated_at: '2026-12-03T10:00:00Z',
  ...fields,
});

function build(plans: OutgoingPlan[], extra: Partial<IcsInput> = {}) {
  return buildIcs({ name: 'Family plans', language: 'en', timeZone: 'Europe/Paris', slotTimes: null, appUrl: APP, plans, ...extra });
}

/** Parses the file (SC-005: it throws on anything invalid) and registers its time zones. */
function parse(ics: string) {
  const cal = new ICAL.Component(ICAL.parse(ics));
  for (const tz of cal.getAllSubcomponents('vtimezone')) ICAL.TimezoneService.register(tz);
  return cal;
}

/** Each date a calendar app would show between from and to: local start and end, and the title. */
function shown(ics: string, from: string, to: string) {
  const cal = parse(ics);
  const events = cal.getAllSubcomponents('vevent').map((v) => new ICAL.Event(v));
  const out: { start: string; end: string; title: string }[] = [];
  const masters = events.filter((e) => !e.isRecurrenceException());
  for (const e of events.filter((ev) => ev.isRecurrenceException())) {
    masters.find((m) => m.uid === e.uid)?.relateException(e);
  }
  const fmt = (t: ICAL.Time) => (t.isDate ? t.toString() : t.toString().slice(0, 16));
  for (const e of masters) {
    if (!e.isRecurring()) {
      out.push({ start: fmt(e.startDate), end: fmt(e.endDate), title: e.summary });
      continue;
    }
    const it = e.iterator();
    for (let next = it.next(); next && next.toString().slice(0, 10) <= to; next = it.next()) {
      const d = e.getOccurrenceDetails(next);
      if (d.startDate.toString().slice(0, 10) < from) continue;
      out.push({ start: fmt(d.startDate), end: fmt(d.endDate), title: d.item.summary });
    }
  }
  return out.sort((a, b) => a.start.localeCompare(b.start));
}

const prop = (ics: string, name: string) => parse(ics).getFirstPropertyValue(name);

function vevent(ics: string): ICAL.Component {
  const v = parse(ics).getFirstSubcomponent('vevent');
  if (!v) throw new Error('no VEVENT');
  return v;
}

describe('the calendar (FR-005)', () => {
  it('has its name, time zone, description and refresh hints', () => {
    const ics = build([]);
    expect(prop(ics, 'x-wr-calname')).toBe('Family plans');
    expect(prop(ics, 'x-wr-timezone')).toBe('Europe/Paris');
    expect(prop(ics, 'x-wr-caldesc')).toBe(`Plans from Our Cocon — ${APP}/calendar`);
    expect(ics).toContain('REFRESH-INTERVAL;VALUE=DURATION:PT1H');
    expect(ics).toContain('X-PUBLISHED-TTL:PT1H');
    expect(ics).not.toContain('METHOD:');
  });

  it('escapes a name that has commas or semicolons, and keeps it on one line', () => {
    const ics = build([], { name: 'Us, the kids; and\nmore' });
    // RFC 5545: an X- property is TEXT, so these are escaped (ical.js leaves X- values as written).
    expect(ics).toContain('X-WR-CALNAME:Us\\, the kids\\; and more\r\n');
    expect(ics).not.toMatch(/^more/m);
  });

  it('speaks the owner’s language (Q9), never translating titles', () => {
    const ics = build([plan()], { language: 'fr' });
    expect(prop(ics, 'x-wr-caldesc')).toBe(`${fr.plansFrom} — ${APP}/calendar`);
    expect(new ICAL.Event(vevent(ics)).description.startsWith(`${fr.openIn} `)).toBe(true);
    expect(new ICAL.Event(vevent(ics)).summary).toBe('Swim');
  });

  it('has the same words in every language', () => {
    expect(Object.keys(fr).sort()).toEqual(Object.keys(en).sort());
    expect(Object.keys(es).sort()).toEqual(Object.keys(en).sort());
    for (const w of [fr, es]) for (const k of Object.keys(en) as (keyof typeof en)[]) expect(w[k]).not.toBe(en[k]);
  });

  it('gives the same bytes for the same Plans, so the ETag holds (FR-011)', () => {
    expect(build([plan()])).toBe(build([plan()]));
  });
});

describe('each Plan (FR-006, FR-007)', () => {
  it('has a stable UID, a sequence that grows with each edit, and its last change', () => {
    const v = (p: OutgoingPlan) => vevent(build([p]));
    const before = v(plan());
    const after = v(plan({ updated_at: '2026-12-05T10:00:00Z' }));
    expect(before.getFirstPropertyValue('uid')).toBe(`${SWIM}@ourcocon.com`);
    expect(Number(after.getFirstPropertyValue('sequence'))).toBeGreaterThan(Number(before.getFirstPropertyValue('sequence')));
    expect(String(before.getFirstPropertyValue('last-modified'))).toBe('2026-12-02T10:00:00Z');
    expect(String(before.getFirstPropertyValue('dtstamp'))).toBe('2026-12-02T10:00:00Z');
  });

  it('links back to the Plan in Cocon, in URL and first in the description (SC-004)', () => {
    const e = new ICAL.Event(vevent(build([plan()])));
    const link = `${APP}/calendar/${SWIM}?date=2027-03-06`;
    expect(e.component.getFirstPropertyValue('url')).toBe(link);
    expect(e.description).toBe(`Open in Cocon: ${link}`);
  });

  it('has its title and place', () => {
    const e = new ICAL.Event(vevent(build([plan({ title: 'Swim, then lunch', location: 'Pool; door B' })])));
    expect(e.summary).toBe('Swim, then lunch');
    expect(e.location).toBe('Pool; door B');
  });

  it('puts timed Plans at their hours in the family’s zone, with a VTIMEZONE', () => {
    const ics = build([plan({ time_type: 'custom', slots: [], start_time: '18:30', end_time: '19:45' })]);
    expect(ics).toContain('DTSTART;TZID=Europe/Paris:20270306T183000');
    expect(ics).toContain('BEGIN:VTIMEZONE');
    expect(shown(ics, '2027-03-01', '2027-03-31')).toEqual([{ start: '2027-03-06T18:30', end: '2027-03-06T19:45', title: 'Swim' }]);
  });

  it('ends a Plan that ends at 24:00 at midnight the next day', () => {
    const ics = build([plan({ time_type: 'custom', slots: [], start_time: '22:00', end_time: '24:00' })]);
    expect(shown(ics, '2027-03-01', '2027-03-31')).toEqual([{ start: '2027-03-06T22:00', end: '2027-03-07T00:00', title: 'Swim' }]);
  });

  it('uses the family’s own slot hours', () => {
    const slotTimes = {
      early_morning: { start: '05:00', end: '08:00' },
      morning: { start: '08:00', end: '11:30' },
      lunch: { start: '11:30', end: '14:00' },
      afternoon: { start: '14:00', end: '18:00' },
      evening: { start: '18:00', end: '23:00' },
    };
    expect(shown(build([plan({ slots: ['morning', 'lunch'] })], { slotTimes }), '2027-03-01', '2027-03-31')).toEqual([
      { start: '2027-03-06T08:00', end: '2027-03-06T14:00', title: 'Swim' },
    ]);
  });
});

describe('across a daylight-saving change (SC-003)', () => {
  // Paris moves to summer time on Sunday 2027-03-28.
  it('keeps slot Plans at the same local hours on both sides', () => {
    const ics = build([plan({ starts_on: '2027-03-27', ends_on: '2027-03-27', slots: ['evening'], recurrence: { freq: 'daily', ends: { type: 'after', count: 3 } } })]);
    expect(shown(ics, '2027-03-27', '2027-03-29')).toEqual([
      { start: '2027-03-27T18:00', end: '2027-03-27T22:00', title: 'Swim' },
      { start: '2027-03-28T18:00', end: '2027-03-28T22:00', title: 'Swim' },
      { start: '2027-03-29T18:00', end: '2027-03-29T22:00', title: 'Swim' },
    ]);
    // And they really are an hour apart in UTC.
    const cal = parse(ics);
    const e = new ICAL.Event(vevent(ics));
    const it = e.iterator();
    const first = it.next();
    it.next();
    const third = it.next();
    expect(first && third && first.toUnixTime() + 2 * 86400 - third.toUnixTime()).toBe(3600);
  });

  it('keeps all-day Plans on their days', () => {
    const ics = build([plan({ starts_on: '2027-03-27', ends_on: '2027-03-29', time_type: 'all_day', slots: [] })]);
    expect(ics).toContain('DTSTART;VALUE=DATE:20270327');
    expect(ics).toContain('DTEND;VALUE=DATE:20270330');
    expect(shown(ics, '2027-03-01', '2027-03-31')).toEqual([{ start: '2027-03-27', end: '2027-03-30', title: 'Swim' }]);
  });
});

describe('repeating Plans (FR-006, SC-002)', () => {
  it('shows a weekly Plan with one moved and one cancelled date', () => {
    const ics = build([
      plan({
        recurrence: { freq: 'weekly', ends: { type: 'never' } },
        exceptions: [x('2027-03-13', { cancelled: true }), x('2027-03-20', { override: { starts_on: '2027-03-21', title: 'Swim (Sunday)', slots: ['afternoon'] } })],
      }),
    ]);
    expect(ics).toMatch(/RRULE:FREQ=WEEKLY;BYDAY=SA;WKST=SU/);
    expect(ics).toContain('EXDATE;TZID=Europe/Paris:20270313T090000');
    expect(ics).toContain('RECURRENCE-ID;TZID=Europe/Paris:20270320T090000');
    expect(shown(ics, '2027-03-01', '2027-03-31')).toEqual([
      { start: '2027-03-06T09:00', end: '2027-03-06T12:00', title: 'Swim' },
      { start: '2027-03-21T14:00', end: '2027-03-21T18:00', title: 'Swim (Sunday)' },
      { start: '2027-03-27T09:00', end: '2027-03-27T12:00', title: 'Swim' },
    ]);
  });

  it('leaves out a date whose people aren’t ticked (Q7)', () => {
    const ics = build([plan({ recurrence: { freq: 'weekly', ends: { type: 'after', count: 3 } }, exceptions: [x('2027-03-13', { cancelled: true, matches: false })] })]);
    expect(shown(ics, '2027-03-01', '2027-03-31').map((o) => o.start)).toEqual(['2027-03-06T09:00', '2027-03-20T09:00']);
  });

  it('sends only the ticked dates of a series that isn’t ticked, each on its own (Q7)', () => {
    const ics = build([plan({ recurrence: null, matches: false, exceptions: [x('2027-03-13', { override: { title: 'Family swim' } })] })]);
    const events = parse(ics).getAllSubcomponents('vevent');
    expect(events).toHaveLength(1);
    expect(events[0]?.getFirstPropertyValue('uid')).toBe(`${SWIM}-2027-03-13@ourcocon.com`);
    expect(events[0]?.getFirstPropertyValue('rrule')).toBeNull();
    expect(shown(ics, '2027-03-01', '2027-03-31')).toEqual([{ start: '2027-03-13T09:00', end: '2027-03-13T12:00', title: 'Family swim' }]);
  });

  it('repeats every other week, counting weeks from Sunday as the app does', () => {
    const ics = build([plan({ recurrence: { freq: 'biweekly', weekdays: [1, 6], ends: { type: 'on', date: '2027-04-03' } } })]);
    expect(ics).toMatch(/RRULE:FREQ=WEEKLY;INTERVAL=2;UNTIL=20270403T215900Z;BYDAY=MO,SA;WKST=SU/);
    expect(shown(ics, '2027-03-01', '2027-04-30').map((o) => o.start.slice(0, 10))).toEqual(['2027-03-06', '2027-03-15', '2027-03-20', '2027-03-29', '2027-04-03']);
  });

  it('skips months without the day, as the engine does', () => {
    const ics = build([plan({ starts_on: '2027-01-31', ends_on: '2027-01-31', recurrence: { freq: 'monthly', ends: { type: 'after', count: 3 } } })]);
    expect(shown(ics, '2027-01-01', '2027-12-31').map((o) => o.start.slice(0, 10))).toEqual(['2027-01-31', '2027-03-31', '2027-05-31']);
  });

  it('repeats a birthday every year on its day', () => {
    const ics = build([plan({ starts_on: '2020-04-02', ends_on: '2020-04-02', time_type: 'all_day', slots: [], recurrence: { freq: 'yearly', ends: { type: 'never' } } })]);
    expect(shown(ics, '2027-01-01', '2028-12-31').map((o) => o.start)).toEqual(['2027-04-02', '2028-04-02']);
  });
});

describe('notes and what never goes out (FR-008, FR-009)', () => {
  it('adds the notes as plain text after the link', () => {
    const e = new ICAL.Event(vevent(build([plan({ notes: '- [ ] towel\n- [x] goggles\n\nBook on [the site](https://pool.example)' })])));
    expect(e.description).toBe(`Open in Cocon: ${APP}/calendar/${SWIM}?date=2027-03-06\n\n☐ towel\n☑ goggles\nBook on the site (https://pool.example)`);
  });

  it('is only the link when notes are off (the database sends none)', () => {
    const e = new ICAL.Event(vevent(build([plan({ notes: null })])));
    expect(e.description).toBe(`Open in Cocon: ${APP}/calendar/${SWIM}?date=2027-03-06`);
  });

  it('never writes people, alerts or other ids', () => {
    const ics = build([plan({ recurrence: { freq: 'weekly', ends: { type: 'never' } }, exceptions: [x('2027-03-13', { override: { title: 'Moved' } })] })]);
    expect(ics).not.toMatch(/ATTENDEE|ORGANIZER|VALARM|CATEGORIES|CLASS:/);
    const uuids = ics.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g) ?? [];
    expect(new Set(uuids)).toEqual(new Set([SWIM]));
  });
});

describe('one Plan (FR-013)', () => {
  it('is a PUBLISH file whose link opens on the tapped date', () => {
    const ics = build([plan({ recurrence: { freq: 'weekly', ends: { type: 'never' } } })], { name: null, single: { date: '2027-03-20' } });
    expect(ics).toContain('METHOD:PUBLISH');
    expect(ics).not.toContain('X-WR-CALNAME');
    expect(ics).not.toContain('REFRESH-INTERVAL');
    expect(new ICAL.Event(vevent(ics)).component.getFirstPropertyValue('url')).toBe(`${APP}/calendar/${SWIM}?date=2027-03-20`);
  });

  it('names the file after the title, safely', () => {
    expect(icsFileName('Swim')).toBe('Swim.ics');
    expect(icsFileName('Lea’s party: 6/12 "big"')).toBe('Lea’s party 6 12 big.ics');
    expect(icsFileName('a\r\nb')).toBe('a b.ics');
    expect(icsFileName('???')).toBe('Plan.ics');
  });
});
