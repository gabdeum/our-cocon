// Spec 098 FR-008: notes as plain text for another calendar's description.
import { describe, expect, it } from 'vitest';
import { notesToCalendarText } from './notes-markdown';

describe('notesToCalendarText', () => {
  it('is empty for no notes', () => {
    expect(notesToCalendarText(null)).toBe('');
    expect(notesToCalendarText('  ')).toBe('');
  });

  it('writes checklists with boxes and lists with bullets and numbers', () => {
    expect(notesToCalendarText('- [ ] onion\n- [x] leek\n\n- swim bag\n* towel\n\n1. park\n2. pay')).toBe(
      '☐ onion\n☑ leek\n• swim bag\n• towel\n1. park\n2. pay',
    );
  });

  it('writes links as text (url), and a bare link once', () => {
    expect(notesToCalendarText('Book on [the site](https://pool.example/book) or https://pool.example')).toBe(
      'Book on the site (https://pool.example/book) or https://pool.example',
    );
  });

  it('drops headings, bold and italic markers but keeps their words', () => {
    expect(notesToCalendarText('# Plan\n**Bring** the _red_ bag')).toBe('Plan\nBring the red bag');
  });

  it('joins a table’s cells', () => {
    expect(notesToCalendarText('| Who | When |\n| --- | --- |\n| Eva | 9:00 |')).toBe('Who · When\nEva · 9:00');
  });

  it('never turns an unsafe link into a link', () => {
    expect(notesToCalendarText('[click](javascript:alert(1))')).toBe('[click](javascript:alert(1))');
  });
});
