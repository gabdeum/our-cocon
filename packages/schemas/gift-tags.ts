import { GIFT_TAG_MAX, GIFT_TAGS_MAX } from './gifts';
import { normalizeText } from './search';

// Spec 113: tags on a wish list's items. A list has no tags of its own: they're its items'.

/** One tag as stored: one line, trimmed, at most 30 characters. */
const clean = (tag: string) => {
  // By character, so an emoji at the end is never cut in half.
  const chars = [...tag.replace(/[\s\p{Cc}]+/gu, ' ').trim()];
  while (chars.join('').length > GIFT_TAG_MAX) chars.pop();
  return chars.join('').trim();
};

/**
 * An item with its tags. None on one the device saved before spec 113 (lib/query.ts keeps lists for a
 * week): it shows until the fresh one loads.
 */
type Tagged = { tags?: readonly string[] };

/** The list's tags, each once, by name. */
export function listTags(gifts: readonly Tagged[]): string[] {
  const seen = new Map<string, string>();
  for (const gift of gifts) for (const tag of gift.tags ?? []) if (!seen.has(normalizeText(tag))) seen.set(normalizeText(tag), tag);
  return [...seen.values()].sort((a, b) => a.localeCompare(b));
}

export const hasTag = (gift: Tagged, tag: string) => (gift.tags ?? []).some((t) => normalizeText(t) === normalizeText(tag));

/**
 * Tags to save: empty ones left out, each once, and one the list already has under other capitals or
 * accents ("salon", "Salon") written as the list does, so the filters never split. At most 10.
 */
export function cleanTags(tags: readonly string[], existing: readonly string[] = []): string[] {
  const known = new Map(existing.map((t) => [normalizeText(t), t]));
  const out = new Map<string, string>();
  for (const raw of tags) {
    const tag = clean(raw);
    const key = normalizeText(tag);
    if (key && !out.has(key)) out.set(key, known.get(key) ?? tag);
  }
  return [...out.values()].slice(0, GIFT_TAGS_MAX);
}
