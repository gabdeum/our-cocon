// Spec 113: tags on a wish list's items.
import { describe, expect, it } from 'vitest';
import { cleanTags, hasTag, listTags } from './gift-tags';
import { GiftTags, giftListSettings, keepsSurprise } from './gifts';

describe('tags', () => {
  it('a list’s tags are its items’, each once, by name', () => {
    expect(listTags([{ tags: ['Salon', 'Élec'] }, { tags: ['salon', 'Cuisine'] }, { tags: [] }])).toEqual(['Cuisine', 'Élec', 'Salon']);
  });

  it('cleanTags trims, drops empties and repeats, and writes a tag as the list does', () => {
    expect(cleanTags(['  living   room ', '', 'KITCHEN', 'Living Room'], ['Living room', 'Kitchen'])).toEqual(['Living room', 'Kitchen']);
    expect(cleanTags(['entree'], ['Entrée'])).toEqual(['Entrée']);
    expect(cleanTags(Array.from({ length: 12 }, (_, i) => `t${i}`))).toHaveLength(10);
    const long = cleanTags([`${'a'.repeat(29)}🛋️`])[0] ?? '';
    expect(long).toBe('a'.repeat(29));
    expect(GiftTags.safeParse(cleanTags(['a\nb', 'x'.repeat(50)])).success).toBe(true);
  });

  it('GiftTags refuses what the database would', () => {
    for (const tags of [['a', 'A'], [''], ['x'.repeat(31)], ['a\u0000b'], Array.from({ length: 11 }, (_, i) => `t${i}`)]) expect(GiftTags.safeParse(tags).success).toBe(false);
  });

  it('hasTag ignores capitals and accents', () => {
    expect(hasTag({ tags: ['Entrée'] }, 'ENTREE')).toBe(true);
    expect(hasTag({ tags: ['Entrée'] }, 'Salon')).toBe(false);
  });
});

describe('gift list mode', () => {
  const s = (raw: unknown) => giftListSettings(raw);
  it('is on for lists from before, and keeps who took what until the date', () => {
    expect(s({}).gift_mode).toBe(true);
    expect(s({ gift_mode: false }).gift_mode).toBe(false);
    expect(keepsSurprise(s({ event_date: '2027-01-10' }), '2027-01-10')).toBe(true);
    expect(keepsSurprise(s({ event_date: '2027-01-10' }), '2027-01-11')).toBe(false);
    expect(keepsSurprise(s({}), '2027-01-10')).toBe(false);
    expect(keepsSurprise(s({ event_date: '2027-01-10', gift_mode: false }), '2027-01-01')).toBe(false);
    expect(keepsSurprise(s({ event_date: '2027-01-10', closed_at: '2026-12-24T10:00:00Z' }), '2027-01-01')).toBe(false);
  });
});
