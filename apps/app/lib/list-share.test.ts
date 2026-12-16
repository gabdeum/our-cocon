// Spec 106: the list share helpers: Copy as text (FR-008), "opened by" (FR-003) and the page's words.
import { describe, expect, it, vi } from 'vitest';
import { strings } from '../strings';
import { classicListText, openedText } from './list-share';
import { guestId } from './shared-list';

vi.mock('expo-linking', () => ({ createURL: (p: string) => `ourcocon://${p}` }));
vi.mock('expo-clipboard', () => ({ setStringAsync: vi.fn() }));

describe('list share', () => {
  it('FR-008: a classic list as text, boxes as ☐ and ☑, its name first', () => {
    expect(classicListText('Weekend jobs', 'Before Sunday\n- [ ] Gutters\n  - [x] Bulbs\r\n* [X] Paint')).toBe('Weekend jobs\n\nBefore Sunday\n☐ Gutters\n  ☑ Bulbs\n☑ Paint');
    expect(classicListText('Empty', '  \n')).toBeNull();
  });

  it('FR-003: who opened the link', () => {
    expect(openedText({ count: 0, names: [] })).toBe('Not opened yet');
    expect(openedText({ count: 1, names: [] })).toBe('opened by 1 person');
    expect(openedText({ count: 3, names: [] })).toBe('opened by 3 people');
    expect(openedText({ count: 1, names: ['Mamie Claire'] })).toBe('opened by Mamie Claire');
    expect(openedText({ count: 2, names: ['Mamie Claire'] })).toBe('opened by Mamie Claire and 1 other');
    expect(openedText({ count: 4, names: ['Mamie Claire', 'Tom'] })).toBe('opened by Mamie Claire and 3 others');
  });

  it('names the family that shared it', () => {
    const by = strings.sharedList.sharedBy;
    expect(by(['Gabriel'])).toBe('Shared by Gabriel');
    expect(by(['Gabriel', 'Eva'])).toBe('Shared by Gabriel & Eva');
    expect(by(['Gabriel', 'Eva', 'Alex'])).toBe('Shared by Gabriel, Eva & Alex');
    expect(by([])).toBe('Shared with you');
  });

  it('FR-003: a browser keeps one random guest id', () => {
    const kept = new Map<string, string>();
    const storage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) };
    const first = guestId(storage);
    expect(first).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect(guestId(storage)).toBe(first);
    expect(guestId(null)).toBeNull();
  });
});
