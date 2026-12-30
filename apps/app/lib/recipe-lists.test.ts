import { afterEach, describe, expect, it } from 'vitest';
import { getPickedList, keepsPickedList, pickChanges, recipeListChoices, recipeListText, setPickedList, toggleAll } from './recipe-lists';

// Spec 114: the rules behind Choose recipes, the Lists pill and Copy as text.
const ids = (...names: string[]) => names.map((id) => ({ id }));

describe('Choose recipes (FR-004)', () => {
  it('Select all, then Deselect all once everything shown is ticked', () => {
    const first = toggleAll(new Set(['a']), ids('a', 'b', 'c'));
    expect(first.all).toBe(false);
    expect([...first.next].sort()).toEqual(['a', 'b', 'c']);
    const then = toggleAll(first.next, ids('a', 'b', 'c'));
    expect(then.all).toBe(true);
    expect([...then.next]).toEqual([]);
  });

  it('while searching, only the recipes shown change', () => {
    expect([...toggleAll(new Set(['z']), ids('a')).next].sort()).toEqual(['a', 'z']);
    expect([...toggleAll(new Set(['z', 'a']), ids('a')).next]).toEqual(['z']);
    // Nothing found: nothing to select.
    expect(toggleAll(new Set(['z']), []).all).toBe(false);
  });

  it('Save sends only what changed here, so a recipe added meanwhile stays', () => {
    expect(pickChanges(new Set(['a', 'b']), new Set(['b', 'c']))).toEqual({ add: ['c'], remove: ['a'] });
    expect(pickChanges(new Set(['a']), new Set(['a']))).toEqual({ add: [], remove: [] });
  });
});

describe('the family’s recipe lists', () => {
  const lists = [
    { id: 'l1', name: 'Weeknight dinners', type: 'recipe', follows_maker: null },
    { id: 'l2', name: 'Packing', type: 'classic', follows_maker: null },
  ];
  it('only recipe lists, without recipes in Recently deleted', () => {
    const rows = [
      { list_id: 'l1', recipe_id: 'a', created_at: '2026-12-30T10:00:00Z' },
      { list_id: 'l1', recipe_id: 'deleted', created_at: '2026-12-30T10:00:00Z' },
    ];
    expect(recipeListChoices(lists, rows, ids('a', 'b'))).toEqual([{ id: 'l1', name: 'Weeknight dinners', maker: null, recipeIds: new Set(['a']) }]);
  });
  it('copies as text: one recipe name per line', () => {
    expect(recipeListText('Weeknight dinners', [{ name: 'Quiche' }, { name: 'Soup' }])).toBe('Weeknight dinners\n\nQuiche\nSoup');
    expect(recipeListText('Empty', [])).toBeNull();
  });
});

describe('the list picked on the Recipes tab (FR-010, NC-37)', () => {
  afterEach(() => setPickedList('me', null));
  it('is this person’s, and nobody’s before they sign in', () => {
    setPickedList('me', 'l1');
    expect(getPickedList('me')).toBe('l1');
    expect(getPickedList('someone else')).toBeNull();
    setPickedList(null, 'l2');
    expect(getPickedList('me')).toBe('l1');
  });
  it('stays through a recipe and its sheets, and goes with another tab', () => {
    for (const path of ['/recipes', '/recipes/123', '/recipes/123/cook', '/recipes/filters', '/timers', '/lists/new']) expect(keepsPickedList(path)).toBe(true);
    for (const path of ['/', '/lists', '/lists/123', '/groceries', '/calendar', '/recipes-old']) expect(keepsPickedList(path)).toBe(false);
  });
});
