import { describe, expect, it } from 'vitest';
import { appendToChecklist, checklistCount, checklistRuns, ListName, NewList, searchList } from './lists';

describe('checklistRuns (spec 105 FR-013)', () => {
  it('finds each checklist, blank lines between items included', () => {
    const body = ['# Jobs', '- [ ] Gutters', '', '- [x] Bulbs', 'Then:', '- [ ] Tap'].join('\n');
    expect(checklistRuns(body)).toEqual([
      { first: 1, last: 3 },
      { first: 5, last: 5 },
    ]);
  });

  it('counts none, one or several', () => {
    expect(checklistCount('Just text')).toBe('0');
    expect(checklistCount('- [ ] A\n- [ ] B')).toBe('1');
    expect(checklistCount('- [ ] A\nText\n- [ ] B')).toBe('many');
    expect(checklistCount('- A bullet\n* [ ] star box')).toBe('1');
  });
});

describe('appendToChecklist (FR-013)', () => {
  it('adds the item after the only checklist, like its last item', () => {
    expect(appendToChecklist('Intro\n- [ ] Gutters\n- [x] Bulbs\n\nOutro', 'Tap washer')).toBe('Intro\n- [ ] Gutters\n- [x] Bulbs\n- [ ] Tap washer\n\nOutro');
    expect(appendToChecklist('  * [ ] Nested', 'More')).toBe('  * [ ] Nested\n  * [ ] More');
  });

  it('keeps Windows line breaks and tidies the item', () => {
    expect(appendToChecklist('- [ ] A\r\n- [ ] B', '  two\n words ')).toBe('- [ ] A\r\n- [ ] B\r\n- [ ] two words');
  });

  it('refuses without exactly one checklist, or a blank item', () => {
    expect(appendToChecklist('No boxes', 'x')).toBeNull();
    expect(appendToChecklist('- [ ] A\nText\n- [ ] B', 'x')).toBeNull();
    expect(appendToChecklist('- [ ] A', '   ')).toBeNull();
  });
});

describe('searchList (FR-005, SC-003)', () => {
  const body = ['## Bathroom', '- [ ] Fix the dripping tap', '- [ ] Tap washer, 15 mm', 'Ask about the [tap](https://example.com)', '- [x] Bulbs'];

  it('finds words inside the body, case and accents ignored, with the first two marked', () => {
    const r = searchList('Weekend jobs', body, 'TAP');
    expect(r).toEqual({
      name: false,
      count: 3,
      hits: [
        { pre: 'Fix the dripping ', hit: 'tap', post: '' },
        { pre: '', hit: 'Tap', post: ' washer, 15 mm' },
      ],
    });
  });

  it('matches every word, and the name too', () => {
    expect(searchList('Crème brûlée night', [], 'creme').name).toBe(true);
    expect(searchList('Jobs', body, 'tap washer').count).toBe(1);
    expect(searchList('Jobs', body, 'tap gruyère').count).toBe(0);
    expect(searchList('Jobs', body, '  ').count).toBe(0);
  });

  it('reads lines as people do: no boxes, heading marks or link syntax', () => {
    expect(searchList('x', body, 'example').count).toBe(0);
    expect(searchList('x', body, 'bathroom').hits).toEqual([{ pre: '', hit: 'Bathroom', post: '' }]);
  });

  it('marks accented words where they are', () => {
    expect(searchList('x', ['Gruyère râpé'], 'rape').hits).toEqual([{ pre: 'Gruyère ', hit: 'râpé', post: '' }]);
  });
});

describe('NewList', () => {
  it('trims the name and refuses an empty or long one', () => {
    expect(ListName.parse('  Weekend jobs ')).toBe('Weekend jobs');
    expect(ListName.safeParse('   ').success).toBe(false);
    expect(ListName.safeParse('x'.repeat(81)).success).toBe(false);
    expect(NewList.safeParse({ type: 'classic', name: 'Jobs', visibility: 'private' }).success).toBe(true);
    expect(NewList.safeParse({ type: 'todo', name: 'Jobs', visibility: 'family' }).success).toBe(false);
  });
});
