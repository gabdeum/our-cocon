// Generated from packages/schemas by `node scripts/function-schemas.mjs` (spec 090). Do not edit by hand.
import { z } from 'npm:zod@4.6.7';
import { GiftListSettings } from './gifts.ts';
import { CHECKLIST_LINE } from './notes.ts';
import { normalizeText, searchWords } from './search.ts';

// Spec 105: the Lists tab. A list's type, name, who sees it and (classic lists) its body, a note in
// the exact format of Plan and To-do notes (notes.ts, notes-markdown.ts: FR-011). Shared by the app
// and, from spec 111, the MCP server. Limits match supabase/migrations/*_lists.sql.

export const ListType = z.enum(['classic', 'gift', 'movie', 'recipe']);
export type ListType = z.infer<typeof ListType>;

/** "The family" or "Only me" (FR-007). */
export const ListVisibility = z.enum(['family', 'private']);
export type ListVisibility = z.infer<typeof ListVisibility>;

/** The types the New list sheet offers: each spec adds its own once it has shipped (FR-007). */
export const OFFERED_LIST_TYPES = ['classic', 'gift', 'movie', 'recipe'] as const satisfies readonly ListType[];

/** Groceries' key in `list_pins` (FR-002): pinned for everyone until they unpin it. */
export const GROCERIES_LIST_KEY = 'groceries';
/** What a pin points at (FR-002): Groceries, or a list's id. */
export const ListPinKey = z.union([z.literal(GROCERIES_LIST_KEY), z.uuid()]);

export const LIST_NAME_MAX = 80;
/** A list body is a note with its own limit (build plan NC-8). */
export const LIST_BODY_MAX = 20000;

export const ListName = z
  .string()
  .trim()
  .min(1, 'Give the list a name.')
  .max(LIST_NAME_MAX, `Keep the name under ${LIST_NAME_MAX} characters.`);

export const ListBody = z.string().max(LIST_BODY_MAX, `Keep the list under ${LIST_BODY_MAX} characters.`);

/** Spec 114: a recipe list holds at most this many recipes. */
export const LIST_RECIPES_MAX = 500;
/** The recipes to put in a list or take out of it, once each. */
export const ListRecipeIds = z
  .array(z.uuid())
  .max(LIST_RECIPES_MAX, `A list can hold up to ${LIST_RECIPES_MAX} recipes.`)
  .transform((ids) => [...new Set(ids)]);

export const NewList = z.strictObject({ type: ListType, name: ListName, visibility: ListVisibility });
export type NewList = z.infer<typeof NewList>;

/** Each type's `settings` (FR-001). Classic, movie and recipe lists have none; gift lists' are spec 107's. */
export const ListSettings = {
  classic: z.strictObject({}),
  gift: GiftListSettings,
  movie: z.strictObject({}),
  recipe: z.strictObject({}),
} as const satisfies Record<ListType, z.ZodType>;

/** For analytics: a list's type, or Groceries. */
export const ListKind = z.enum(['classic', 'gift', 'movie', 'recipe', 'groceries']);
export type ListKind = z.infer<typeof ListKind>;

/** The Lists tab's chips (FR-005): All, a type, or the lists with an active link. */
export const ListFilter = z.enum(['all', 'classic', 'gift', 'movie', 'recipe', 'shared']);
export type ListFilter = z.infer<typeof ListFilter>;

// --- Checklists in a body (FR-013) -------------------------------------------------------------

const LINE_BREAK = /\r?\n/;

/**
 * The body's checklists: runs of checklist lines (0-based, first and last), blank lines allowed
 * between items. Anything else (a paragraph, a heading, a bullet) ends a checklist.
 */
export function checklistRuns(body: string): { first: number; last: number }[] {
  const runs: { first: number; last: number }[] = [];
  let open: { first: number; last: number } | null = null;
  body.split(LINE_BREAK).forEach((line, i) => {
    if (CHECKLIST_LINE.test(line)) {
      if (open) open.last = i;
      else {
        open = { first: i, last: i };
        runs.push(open);
      }
    } else if (line.trim() !== '') open = null;
  });
  return runs;
}

/** How many checklists, for `list_edited` and the bottom bar: none, one or several. */
export function checklistCount(body: string): '0' | '1' | 'many' {
  const n = checklistRuns(body).length;
  return n === 0 ? '0' : n === 1 ? '1' : 'many';
}

/**
 * FR-013 "Add to the checklist": the body with `- [ ] item` after the last item of its only
 * checklist, written like that item (its indent and marker). Null when the body hasn't exactly one
 * checklist, or the item is blank.
 */
export function appendToChecklist(body: string, item: string): string | null {
  const text = item.replace(/\s+/g, ' ').trim();
  const [run, ...others] = checklistRuns(body);
  if (!text || !run || others.length > 0) return null;
  const lines = body.split(LINE_BREAK);
  const start = CHECKLIST_LINE.exec(lines[run.last] ?? '')?.[1] ?? '- [';
  lines.splice(run.last + 1, 0, `${start} ] ${text}`);
  return lines.join(body.includes('\r\n') ? '\r\n' : '\n');
}

// --- Search (FR-005) ---------------------------------------------------------------------------

/** One matched line inside a list, split around the first matched word for the honey mark. */
export interface ListSearchHit {
  pre: string;
  hit: string;
  post: string;
}

/**
 * What a search finds in one list: whether its name matches, and the lines of its content where
 * every word of the query appears (case and accents ignored), the first two split for highlighting.
 * Each type gives its own lines: a classic list's body lines, Groceries' item names, later a gift's
 * name or a title's cast.
 */
export function searchList(name: string, lines: readonly string[], query: string): { name: boolean; count: number; hits: ListSearchHit[] } {
  const words = searchWords(query);
  if (words.length === 0) return { name: false, count: 0, hits: [] };
  const matches = (text: string) => {
    const n = normalizeText(text);
    return words.every((w) => n.includes(w));
  };
  const found = lines.map((l) => plainLine(l)).filter((l) => l !== '' && matches(l));
  // The whole query when it's there as typed ("tap washer"), else its first word.
  const phrase = words.join(' ');
  const first = words[0] ?? '';
  const mark = (l: string) => (normalizeText(l).includes(phrase) ? highlight(l, phrase) : highlight(l, first));
  return { name: matches(name), count: found.length, hits: found.slice(0, 2).map(mark) };
}

/** A body line as people read it: no checklist box, bullet, heading marks or link syntax. */
function plainLine(line: string): string {
  return line
    .replace(CHECKLIST_LINE, (_a, _s, _b, label?: string) => label ?? '')
    .replace(/^\s*(?:#{1,6}\s+|[-*+]\s+|\d+[.)]\s+)/, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_`]/g, '')
    .replace(/^\|?|\|?$/g, '')
    .replace(/\s*\|\s*/g, ' · ')
    .trim();
}

/** The line split around `word`'s first match, found on the normalised text (same length per letter). */
function highlight(line: string, word: string): ListSearchHit {
  // Normalising keeps one character per character here (accents dropped, quotes swapped), except
  // where a letter decomposes into more; then fall back to no mark rather than a wrong one.
  const n = normalizeText(line);
  const i = n.length === line.length ? n.indexOf(word) : -1;
  if (i === -1) return { pre: line, hit: '', post: '' };
  return { pre: line.slice(0, i), hit: line.slice(i, i + word.length), post: line.slice(i + word.length) };
}
