/**
 * Spec 031 FR-005: how ingredient text is normalised before matching. The same functions run on
 * what people type (app, MCP server) and on the catalog's names when `pnpm run catalog` builds the
 * match table, so both sides always agree. No dependencies: the generator imports it as is.
 */

export type SizeWordText = 'small' | 'medium' | 'large';

export interface ParsedIngredientText {
  /** Every word except size words and amounts, normalised: tried first, so "ground beef" stays whole. */
  full: string;
  /** `full` without descriptors ("finely chopped red onions" → "red onion"). */
  core: string;
  size_word: SizeWordText | null;
  /** Descriptors, brackets and what follows a comma, as written ("finely chopped"). */
  prep: string | null;
}

const SIZE_WORDS: Record<string, SizeWordText> = {
  small: 'small', medium: 'medium', large: 'large', big: 'large',
  // Spec 078: French and Spanish, folded.
  petit: 'small', petite: 'small', moyen: 'medium', moyenne: 'medium', gros: 'large', grosse: 'large', grand: 'large', grande: 'large',
  pequeno: 'small', pequena: 'small', mediano: 'medium', mediana: 'medium',
};

/** Words that describe how an ingredient is prepared or bought, not what it is. */
const DESCRIPTORS = new Set([
  'finely', 'coarsely', 'roughly', 'thinly', 'thickly', 'freshly', 'lightly', 'very', 'well', 'extra',
  'chopped', 'diced', 'minced', 'sliced', 'grated', 'shredded', 'crushed', 'cubed', 'halved', 'quartered',
  'julienned', 'mashed', 'pureed', 'peeled', 'deseeded', 'seeded', 'cored', 'pitted', 'trimmed', 'rinsed',
  'drained', 'washed', 'beaten', 'whisked', 'melted', 'softened', 'chilled', 'cold', 'warm', 'room',
  'temperature', 'fresh', 'dried', 'frozen', 'canned', 'tinned', 'toasted', 'roasted', 'ground', 'boneless',
  'skinless', 'skin', 'bone', 'on', 'in', 'optional', 'plus', 'more', 'for', 'serving', 'garnish', 'to',
  'taste', 'about', 'approximately', 'packed', 'heaping', 'heaped', 'level', 'sifted', 'uncooked', 'cooked',
  'raw', 'ripe', 'organic', 'unsalted', 'salted', 'divided', 'thawed', 'torn', 'zested', 'juiced', 'cut',
  'into', 'pieces', 'piece', 'chunks', 'wedges', 'rings', 'strips', 'cubes', 'thin', 'thick', 'good',
  'quality', 'store', 'bought', 'homemade', 'storebought', 'a', 'an', 'the', 'of', 'some', 'few',
  // Spec 078: French, folded.
  'finement', 'grossierement', 'hache', 'hachee', 'haches', 'hachees', 'emince', 'emincee', 'eminces', 'emincees', 'coupe', 'coupee',
  'coupes', 'coupees', 'rape', 'rapee', 'rapes', 'rapees', 'pele', 'pelee', 'peles', 'pelees', 'ecrase', 'ecrasee', 'ecrases',
  'ecrasees', 'fondu', 'fondue', 'ramolli', 'cuit', 'cuite', 'cuits', 'cuites', 'cru', 'crue', 'crus', 'frais', 'fraiche',
  'fraiches', 'sec', 'seche', 'secs', 'seches', 'surgele', 'surgelee', 'surgeles', 'surgelees', 'moulu', 'moulue',
  'cubes', 'tranches', 'rondelles', 'lamelles', 'morceaux', 'quartiers', 'bio',
  'environ', 'pour', 'servir', 'decorer', 'gout', 'facultatif', 'quelques',
  // Spanish, folded.
  'finamente', 'picado', 'picada', 'picados', 'picadas', 'rallado', 'rallada', 'rallados', 'ralladas', 'cortado', 'cortada',
  'cortados', 'cortadas', 'pelado', 'pelada', 'pelados', 'peladas', 'triturado', 'triturada', 'derretido', 'derretida',
  'cocido', 'cocida', 'cocidos', 'cocidas', 'crudo', 'cruda', 'fresco', 'fresca', 'frescos', 'frescas', 'seco', 'seca', 'secos',
  'secas', 'congelado', 'congelada', 'congelados', 'congeladas', 'molido', 'molida', 'dados', 'rodajas', 'trozos', 'tiras',
  'aproximadamente', 'para', 'decorar', 'gusto', 'opcional', 'unos', 'unas',
]);

/** Connecting words dropped from the ends of a name ("onion and" after "finely chopped and"). */
const EDGE_WORDS = new Set(['and', 'or', 'of', 'with', 'a', 'an', 'the', 'et', 'ou', 'de', 'du', 'des', 'avec', 'un', 'une', 'le', 'la', 'les', 'y', 'o', 'con', 'del', 'el', 'los', 'las', 'al']);

const IRREGULAR: Record<string, string> = {
  leaves: 'leaf', loaves: 'loaf', halves: 'half', knives: 'knife', geese: 'goose', mice: 'mouse', feet: 'foot', teeth: 'tooth',
};

const AMOUNT = /^[\d.,/½⅓⅔¼¾⅛-]+$/;

/** Lower case, no accents, letters and digits only ("Za’atar" → "zaatar", "all-purpose" → "all purpose"). */
export function foldText(text: string): string {
  return text
    // Spec 078: French elision ("d’huile" is "huile") and ligatures ("œuf" is "oeuf").
    .replace(/(^|[\s(])(d|l|j|qu)['’‘]/gi, '$1')
    .replace(/œ/gi, 'oe')
    .replace(/æ/gi, 'ae')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/['’‘`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** English singular of one folded word. Crude on purpose: it only has to agree with itself. */
export function singularWord(word: string): string {
  const irregular = IRREGULAR[word];
  if (irregular) return irregular;
  if (word.length <= 3) return word;
  if (word.endsWith('ies') && word.length > 4) return `${word.slice(0, -3)}y`;
  // French: "poireaux", "choux" (spec 078). Spanish plurals only need to agree with themselves.
  if (/(eaux|oux)$/.test(word)) return word.slice(0, -1);
  if (word.endsWith('oes')) return word.slice(0, -2);
  if (/(sses|shes|ches|xes|zes)$/.test(word)) return word.slice(0, -2);
  if (/(ss|us|is)$/.test(word)) return word;
  if (word.endsWith('s')) return word.slice(0, -1);
  return word;
}

/** A name as stored in the match table: folded, each word singular. */
export function normaliseName(name: string): string {
  return foldText(name).split(' ').filter(Boolean).map(singularWord).join(' ');
}

function trimEdges(words: string[]): string[] {
  let start = 0;
  let end = words.length;
  while (start < end && EDGE_WORDS.has(words[start] as string)) start += 1;
  while (end > start && EDGE_WORDS.has(words[end - 1] as string)) end -= 1;
  return words.slice(start, end);
}

/** Splits an ingredient as written into what to match and what to keep as a preparation note. */
export function parseIngredientText(text: string): ParsedIngredientText {
  const notes: string[] = [];
  let head = text.replace(/\(([^)]*)\)/g, (_, inside: string) => {
    if (inside.trim()) notes.push(inside.trim());
    return ' ';
  });
  const comma = head.search(/[,;]/);
  let tail: string | null = null;
  if (comma >= 0) {
    tail = head.slice(comma + 1).trim() || null;
    head = head.slice(0, comma);
  }

  let size: SizeWordText | null = null;
  const fullWords: string[] = [];
  const coreWords: string[] = [];
  const prepWords: string[] = [];
  for (const raw of head.split(/\s+/).filter(Boolean)) {
    const folded = foldText(raw);
    if (!folded || AMOUNT.test(raw)) continue;
    const parts = folded.split(' ');
    const sizeWord = parts.length === 1 ? SIZE_WORDS[folded] : undefined;
    if (sizeWord) {
      size ??= sizeWord;
      continue;
    }
    fullWords.push(...parts);
    if (parts.every((p) => DESCRIPTORS.has(p))) prepWords.push(raw);
    else coreWords.push(...parts);
  }

  const full = trimEdges(fullWords).map(singularWord).join(' ');
  const core = trimEdges(coreWords).map(singularWord).join(' ') || full;
  const prepParts = [prepWords.join(' '), ...notes, tail ?? ''].map((p) => p.trim()).filter(Boolean);
  const prep = prepParts.length > 0 ? prepParts.join(', ').slice(0, 80).trim() : null;
  return { full, core, size_word: size, prep };
}

/**
 * The name cooks read: no brackets and nothing after a comma ("Onion (sauce), finely chopped" →
 * "Onion"). Brackets only tell two rows of one ingredient apart while editing; what follows a
 * comma is how it's prepared (`ingredientNote`). The name as is when nothing would be left.
 */
export function ingredientName(name: string): string {
  const short = name
    .replace(/\([^)]*\)/g, ' ')
    .split(/[,;]/)[0]
    ?.replace(/\s+/g, ' ')
    .trim();
  return short || name.trim();
}

/**
 * Spec 051 FR-007: "Gruyère, grated" → name "Gruyère", detail "grated". Splits at the first comma
 * outside brackets, so "Flour (00, fine)" stays whole. The detail is saved as `prep_note`; a name
 * never keeps it.
 */
export function splitIngredientDetail(text: string): { name: string; detail: string | null } {
  let depth = 0;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (c === '(') depth += 1;
    else if (c === ')') depth = Math.max(0, depth - 1);
    else if (c === ',' && depth === 0) {
      const name = text.slice(0, i).trim();
      if (!name) break;
      return { name, detail: text.slice(i + 1).replace(/\s+/g, ' ').trim().slice(0, 80).trim() || null };
    }
  }
  return { name: text.trim(), detail: null };
}

/** How it's prepared, shown in steps: the row's prep note, else what follows a comma in its name. */
export function ingredientNote(name: string, prepNote?: string | null): string | null {
  if (prepNote?.trim()) return prepNote.trim();
  const unbracketed = name.replace(/\([^)]*\)/g, ' ');
  const comma = unbracketed.search(/[,;]/);
  if (comma < 0) return null;
  return unbracketed.slice(comma + 1).replace(/\s+/g, ' ').trim() || null;
}
