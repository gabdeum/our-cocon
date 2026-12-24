// Spec 107 FR-004: what a shop's page says about its product. JSON-LD `Product` / `Offer` first,
// then microdata, then Open Graph and Twitter tags, then `<title>`; each field from the first source
// that has it. Shops write these by hand, so reading is lenient (spec 113): broken JSON, prices as
// text ("1 299,00 €"), http photos. Plain text in, plain fields out: nothing here fetches, and no
// HTML is kept.

export interface PagePreview {
  name: string | null;
  price_cents: number | null;
  currency: string | null;
  shop_name: string | null;
  images: string[];
}

const NAME_MAX = 120;
const SHOP_MAX = 80;
const IMAGES_MAX = 8;
const URL_MAX = 2048;
/** Currencies without cents (as packages/schemas/gifts.ts › currencyDigits). */
const NO_CENTS = new Set(['JPY', 'KRW', 'CLP', 'ISK', 'HUF', 'TWD', 'VND', 'XAF', 'XOF', 'COP', 'PYG', 'UGX']);

/** HTML's names for the characters 160 to 255, in order. */
const LATIN1 =
  'nbsp iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr deg plusmn sup2 sup3 acute micro para middot cedil sup1 ordm raquo frac14 frac12 frac34 iquest Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig agrave aacute acirc atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc uuml yacute thorn yuml'.split(' ');
const ENTITIES = new Map<string, string>([
  ...LATIN1.map((name, i): [string, string] => [name, String.fromCharCode(160 + i)]),
  ['amp', '&'], ['lt', '<'], ['gt', '>'], ['quot', '"'], ['apos', "'"], ['euro', '€'], ['OElig', 'Œ'], ['oelig', 'œ'], ['hellip', '…'],
  ['lsquo', '‘'], ['rsquo', '’'], ['ldquo', '“'], ['rdquo', '”'], ['ndash', '–'], ['mdash', '—'], ['trade', '™'], ['bull', '•'],
]);

function decode(text: string): string {
  return text.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8}\d{0,2});/gi, (all, code: string) => {
    if (code[0] === '#') {
      const n = code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : '';
    }
    // Names are case-sensitive (Eacute, eacute); a shouted &AMP; still reads.
    return ENTITIES.get(code) ?? ENTITIES.get(code.toLowerCase()) ?? all;
  });
}

/** One line of plain text, cut to `max` characters (on a word when it can). */
function clean(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  // Tags inside a name ("<b>Bike</b>") are dropped, then the text is one line. Cut first, and no
  // `<` inside a tag: a page of nothing but `<` costs one pass.
  const text = decode(value.slice(0, 4000).replace(/<[^<>]*>/g, ' ')).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!text) return null;
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const space = cut.lastIndexOf(' ');
  return (space > max * 0.6 ? cut.slice(0, space) : cut).trim();
}

/**
 * A price as a number: "129.00", 129, "1,299.00", "1 299,00 €", "1.299,00", "ab 49,90 €". The last
 * separator is the decimal one, unless it's a comma (or, with a €, a dot) before
 * exactly three digits, or comes twice.
 */
function toAmount(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) && value >= 0 ? value : null;
  if (typeof value !== 'string' || value.length > 60) return null;
  // The first number in it, its spaces (thousands) dropped.
  const text = /\d[\d\s.,'’\u00a0\u202f]*/.exec(decode(value))?.[0]?.replace(/[\s'’\u00a0\u202f]/g, '').replace(/[.,]+$/, '');
  if (!text || /-\s*\d/.test(value.slice(0, 3))) return null;
  const at = Math.max(text.lastIndexOf('.'), text.lastIndexOf(','));
  let plain = text;
  if (at >= 0) {
    const mark = text[at] as string;
    const repeated = text.indexOf(mark) !== at;
    const thousands = repeated || (text.length - at === 4 && (mark === ',' || value.includes('€')));
    plain = thousands ? text.replace(/[.,]/g, '') : `${text.slice(0, at).replace(/[.,]/g, '')}.${text.slice(at + 1)}`;
  }
  const n = Number(plain);
  return Number.isFinite(n) ? n : null;
}

function toCents(value: unknown, currency: string | null): number | null {
  const n = toAmount(value);
  if (n === null || n > 9_999_999) return null;
  return currency && NO_CENTS.has(currency) ? Math.round(n) : Math.round(n * 100);
}

/** "EUR", or the sign in a price written as text. */
function toCurrency(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = decode(value).trim();
  if (/^[A-Za-z]{3}$/.test(text)) return text.toUpperCase();
  if (text.length > 60) return null;
  if (text.includes('€')) return 'EUR';
  if (text.includes('£')) return 'GBP';
  return /\b(EUR|USD|GBP|CHF|CAD|AUD|MXN|SEK|NOK|DKK|PLN)\b/.exec(text)?.[1] ?? null;
}

/** An https image address, made absolute from the page's own address. */
function imageUrl(value: unknown, base: URL): string | null {
  const raw = typeof value === 'string' ? value : value && typeof value === 'object' ? ((value as Record<string, unknown>).url ?? (value as Record<string, unknown>).contentUrl) : null;
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try {
    const url = new URL(decode(raw.trim()), base);
    // Almost every shop serves its photos over https too; an http one is never fetched.
    if (url.protocol === 'http:' && url.port === '') url.protocol = 'https:';
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    const out = url.toString();
    return out.length <= URL_MAX ? out : null;
  } catch {
    return null;
  }
}

const asArray = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]);
const asNode = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
/** "Product", "schema:Product" and "https://schema.org/Product" alike. */
const isType = (node: Record<string, unknown>, ...types: string[]) =>
  asArray(node['@type']).some((t) => typeof t === 'string' && types.includes(t.replace(/^.*[/:#]/, '').toLowerCase()));

/** The text between `open` (a tag's start, case-insensitive) and `close`, found with indexOf so a
 * page full of unclosed tags costs one pass, never a regex's backtracking; at most `max` blocks. */
function blocks(html: string, open: RegExp, close: string, max: number): { tag: string; body: string }[] {
  const lower = html.toLowerCase();
  const out: { tag: string; body: string }[] = [];
  let from = 0;
  while (out.length < max) {
    open.lastIndex = from;
    const m = open.exec(html);
    if (!m) break;
    const tagEnd = html.indexOf('>', m.index);
    if (tagEnd < 0) break;
    const end = lower.indexOf(close, tagEnd + 1);
    if (end < 0) break;
    out.push({ tag: html.slice(m.index, tagEnd + 1), body: html.slice(tagEnd + 1, end) });
    from = end + close.length;
  }
  return out;
}

const LD_SCRIPTS_MAX = 20;
const ldScripts = (html: string) =>
  blocks(html, /<script\b/gi, '</script>', 200)
    .filter((b) => /type\s*=\s*["']?application\/ld(?:\+|&#43;|&#x2b;)json/i.test(b.tag))
    .slice(0, LD_SCRIPTS_MAX)
    .map((b) => b.body);

/** JSON as shops write it: as is; else without comments, line breaks in text and trailing commas; else HTML-encoded. */
function parseJson(body: string): unknown {
  const text = body.trim().replace(/^(?:<!--|\/\*\s*<!\[CDATA\[\s*\*\/|\/\/\s*<!\[CDATA\[|<!\[CDATA\[)/, '').replace(/(?:-->|\/\*\s*\]\]>\s*\*\/|\/\/\s*\]\]>|\]\]>)$/, '').trim().replace(/;$/, '');
  // eslint-disable-next-line no-control-regex -- control characters inside strings are what breaks it
  const mended = text.replace(/[\u0000-\u001f]+/g, ' ').replace(/,(\s?[}\]])/g, '$1');
  for (const attempt of [text, mended, decode(mended)]) {
    try {
      return JSON.parse(attempt);
    } catch {
      // The next reading.
    }
  }
  return null;
}

/** Where a page's own product hides: never lists of other products (`isRelatedTo`, `itemListElement`). */
const LD_INSIDE = ['@graph', 'mainEntity', 'mainEntityOfPage', 'about', 'hasVariant'];

/** Every JSON object in the page's `application/ld+json` scripts, `@graph`s and nesting opened up. */
function ldNodes(html: string): Record<string, unknown>[] {
  const nodes: Record<string, unknown>[] = [];
  const walk = (v: unknown, depth: number) => {
    if (depth > 8 || nodes.length > 400) return;
    if (Array.isArray(v)) return v.forEach((x) => walk(x, depth + 1));
    const o = asNode(v);
    // A bare reference (`{"@id": …}`) says nothing itself: `fromJsonLd` looks it up.
    if (!o || (typeof o['@id'] === 'string' && Object.keys(o).length === 1)) return;
    nodes.push(o);
    for (const key of LD_INSIDE) if (o[key]) walk(o[key], depth + 1);
  };
  for (const body of ldScripts(html)) walk(parseJson(body), 0);
  return nodes;
}

/** The price asked, not the crossed-out one. */
function offerPrice(offer: Record<string, unknown>): { price: number; currency: string | null } | null {
  const specs = asArray(offer.priceSpecification).map(asNode).filter((x) => x !== null);
  const asked = specs.find((x) => !/ListPrice|StrikethroughPrice|SRP|MSRP/i.test(String(x.priceType ?? ''))) ?? specs[0];
  for (const [value, code] of [
    [offer.price, offer.priceCurrency ?? asked?.priceCurrency],
    [asked?.price ?? asked?.minPrice, asked?.priceCurrency ?? offer.priceCurrency],
    [offer.lowPrice, offer.priceCurrency],
  ]) {
    const currency = toCurrency(code) ?? toCurrency(value);
    const price = toCents(value, currency);
    // 0 is a price a shop left empty.
    if (price) return { price, currency };
  }
  return null;
}

const LD_LIST_MAX = 50;

function fromJsonLd(html: string, base: URL): Partial<PagePreview> {
  const nodes = ldNodes(html);
  const byId = new Map(nodes.flatMap((n) => (typeof n['@id'] === 'string' && Object.keys(n).length > 1 ? [[n['@id'], n] as const] : [])));
  /** `{"@id": "#offer"}` points at another object on the page. */
  const whole = (v: unknown) => {
    const node = asNode(v);
    return node && typeof node['@id'] === 'string' && Object.keys(node).length === 1 ? (byId.get(node['@id']) ?? node) : node;
  };
  const products = nodes.filter((n) => isType(n, 'product', 'productgroup', 'individualproduct', 'productmodel'));
  const product = products.find((n) => clean(n.name, NAME_MAX) !== null) ?? products[0];
  if (!product) return {};
  // References multiply (100 to one node holding 100 more…): each list is cut, and a node counts once.
  const nodesIn = (v: unknown) => [...new Set(asArray(v).slice(0, LD_LIST_MAX).map(whole).filter((x) => x !== null))];
  const offersOf = (n: Record<string, unknown>) => nodesIn(n.offers).flatMap((offer) => [...nodesIn(offer.offers), offer]);
  const variants = nodesIn(product.hasVariant);
  const offers = [...new Set([product, ...variants].flatMap(offersOf))].slice(0, 200);
  const priced = offers.map(offerPrice).find((x) => x !== null) ?? null;
  const seller = offers.map((o) => whole(o.seller)?.name).find(Boolean);
  const images = [product, ...variants].map((n) => asArray(n.image).slice(0, LD_LIST_MAX).map((i) => imageUrl(whole(i) ?? i, base)).filter((u): u is string => u !== null)).find((list) => list.length > 0);
  return {
    name: clean(product.name, NAME_MAX),
    price_cents: priced?.price ?? null,
    currency: priced?.currency ?? null,
    shop_name: clean(seller, SHOP_MAX),
    images: images ?? [],
  };
}

const attribute = (tag: string, name: string): string | undefined => {
  const m = new RegExp(`[\\s"']${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag);
  return m?.[1] ?? m?.[2] ?? m?.[3];
};

/** `itemprop`s inside the page's `schema.org/Product`: the older way to say what JSON-LD says. */
function fromMicrodata(html: string, base: URL): Partial<PagePreview> {
  const start = html.search(/itemtype\s*=\s*["']?https?:\/\/schema\.org\/Product\b/i);
  if (start < 0) return {};
  const found = new Map<string, string>();
  const images: string[] = [];
  const prop = /<[a-z][a-z0-9]*\s[^<>]{0,2000}?itemprop\s*=/gi;
  prop.lastIndex = html.indexOf('>', start) + 1;
  for (let i = 0; i < 200; i++) {
    const m = prop.exec(html);
    if (!m) break;
    const end = html.indexOf('>', prop.lastIndex);
    if (end < 0) break;
    const tag = html.slice(m.index, end + 1);
    prop.lastIndex = end + 1;
    const next = html.indexOf('<', end);
    const value = attribute(tag, 'content') ?? attribute(tag, 'src') ?? attribute(tag, 'href') ?? html.slice(end + 1, next < 0 ? end + 1 : next);
    for (const key of (attribute(tag, 'itemprop') ?? '').toLowerCase().split(/\s+/)) {
      if (key === 'image') {
        const image = imageUrl(value, base);
        if (image) images.push(image);
      } else if (key && value.trim() && !found.has(key)) found.set(key, value);
    }
  }
  const price = found.get('price') ?? found.get('lowprice');
  const currency = toCurrency(found.get('pricecurrency')) ?? toCurrency(price);
  const cents = toCents(price, currency);
  return { name: clean(found.get('name'), NAME_MAX), price_cents: cents || null, currency: cents ? currency : null, images };
}

/** `<meta property|name="key" content="…">`, every one, in the page's order. */
function metas(html: string): { key: string; content: string }[] {
  const out: { key: string; content: string }[] = [];
  // indexOf, not a regex: an unclosed `<meta` stops the scan instead of rescanning the page.
  const open = /<meta\b/gi;
  const tags: string[] = [];
  for (let m = open.exec(html); m && tags.length < 500; m = open.exec(html)) {
    const end = html.indexOf('>', m.index);
    if (end < 0) break;
    tags.push(html.slice(m.index, end + 1));
    open.lastIndex = end + 1;
  }
  for (const tag of tags) {
    const key = attribute(tag, 'property') ?? attribute(tag, 'name') ?? attribute(tag, 'itemprop');
    const content = attribute(tag, 'content');
    if (key && content !== undefined) out.push({ key: key.trim().toLowerCase(), content });
  }
  return out;
}

const IMAGE_KEYS = new Set(['og:image', 'og:image:secure_url', 'og:image:url', 'twitter:image', 'twitter:image:src', 'image']);

function fromMetas(html: string, base: URL): Partial<PagePreview> {
  const all = metas(html);
  const first = (...keys: string[]) => keys.map((k) => all.find((m) => m.key === k && m.content.trim())?.content).find((v) => v !== undefined);
  // Twitter's cards show a price as a labelled line ("Price" / "$129").
  const labelled = [1, 2].find((n) => /price|prix|precio/i.test(first(`twitter:label${n}`) ?? ''));
  const raw = first('product:sale_price:amount', 'product:price:amount', 'og:price:amount', 'product:price', 'price', ...(labelled ? [`twitter:data${labelled}`] : []));
  const currency = toCurrency(first('product:sale_price:currency', 'product:price:currency', 'og:price:currency', 'pricecurrency')) ?? toCurrency(raw);
  const price = toCents(raw, currency) || null;
  return {
    name: clean(first('og:title', 'twitter:title'), NAME_MAX),
    price_cents: price,
    currency: price === null ? null : currency,
    shop_name: clean(first('og:site_name', 'application-name'), SHOP_MAX),
    images: all.filter((m) => IMAGE_KEYS.has(m.key)).map((m) => imageUrl(m.content, base)).filter((u): u is string => u !== null),
  };
}

const pageTitle = (html: string) => clean(blocks(html, /<title\b/gi, '</title>', 1)[0]?.body, NAME_MAX);

const letters = (text: string) => text.normalize('NFD').toLowerCase().replace(/[^a-z0-9]/g, '');

/** "Lampe Tay | Kave Home" is "Lampe Tay": a title's last part goes when it's only the shop's name. */
function withoutShop(name: string | null, shop: string | null, url: URL): string | null {
  const m = name && /^(.*\S)\s+[|–—·•-]\s+([^|–—·•]+)$/.exec(name);
  if (!m) return name;
  const last = letters(m[2] ?? '');
  const host = letters(hostName(url).split('.').slice(0, -1).join(''));
  return last && (last === letters(shop ?? '') || last === host || last === letters(hostName(url))) ? (m[1] ?? name) : name;
}

/** "lepetitatelier.com" from https://www.lepetitatelier.com/…: the shop when the page doesn't say. */
const hostName = (url: URL) => url.hostname.replace(/^www\./, '').slice(0, SHOP_MAX);

/** FR-004: the product the page shows. `url` is the page's final address (after redirects). */
export function readPage(html: string, url: URL): PagePreview {
  const sources = [fromJsonLd(html, url), fromMicrodata(html, url), fromMetas(html, url), { name: pageTitle(html) }] as Partial<PagePreview>[];
  const pick = <K extends keyof PagePreview>(key: K) => sources.map((s) => s[key]).find((v) => v !== undefined && v !== null) ?? null;
  const priced = sources.find((s) => s.price_cents !== undefined && s.price_cents !== null);
  const images = [...new Set(sources.flatMap((s) => s.images ?? []))].slice(0, IMAGES_MAX);
  const shop = pick('shop_name') as string | null;
  return {
    name: withoutShop(pick('name') as string | null, shop, url),
    price_cents: priced?.price_cents ?? null,
    currency: priced?.currency ?? null,
    shop_name: shop ?? hostName(url),
    images,
  };
}

const CHALLENGE_TITLE = /^(access (to this page has been )?denied|just a moment|un instant|attention required|robot or human|pardon our interruption|are you (a robot|human)|please wait|forbidden|403\b|security check|bot verification|verifying|one moment)/i;
const CHALLENGE_BODY = /captcha-delivery\.com|px-captcha|bm-verify|cf-chl-|_Incapsula_Resource|challenge-platform/i;

/** The shop's "are you a robot?" page in place of the product's. We never answer it. */
export function isChallenge(html: string, page: PagePreview): boolean {
  if (page.price_cents !== null) return false;
  return CHALLENGE_TITLE.test(pageTitle(html) ?? '') || (page.images.length === 0 && CHALLENGE_BODY.test(html));
}

/**
 * A name from the address alone, for a page that can't be read: "/fr/p/lampe-de-table-tay" is
 * "Lampe de table tay". Null when the address holds no words, only a reference.
 */
export function nameFromAddress(url: URL): string | null {
  for (const segment of url.pathname.split('/').reverse()) {
    let text = segment;
    try {
      text = decodeURIComponent(segment);
    } catch {
      // Kept as written.
    }
    const words = text
      .replace(/\.[a-z]{2,5}$/i, '')
      .split(/[-_+\s]+/)
      // Not a reference: "p01165813", "549283999", "PSM00224348FR".
      .filter((w) => w && !/\d{4,}/.test(w));
    if (words.filter((w) => /^\p{L}{3,}$/u.test(w)).length < 2) continue;
    const name = clean(words.join(' '), NAME_MAX);
    if (name) return name.charAt(0).toUpperCase() + name.slice(1);
  }
  return null;
}

export const shopFromAddress = hostName;

/** Nothing worth filling in: no name, no price, no photo. */
export const isEmpty = (p: PagePreview) => p.name === null && p.price_cents === null && p.images.length === 0;
