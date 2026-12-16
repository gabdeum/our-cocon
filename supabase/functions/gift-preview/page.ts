// Spec 107 FR-004: what a shop's page says about its product. JSON-LD `Product` / `Offer` first,
// then Open Graph, then `<title>`; each field from the first source that has it. Plain text in,
// plain fields out: nothing here fetches, and no HTML is kept.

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

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };

function decode(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (all, code: string) => {
    if (code[0] === '#') {
      const n = code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : '';
    }
    return ENTITIES[code.toLowerCase()] ?? all;
  });
}

/** One line of plain text, cut to `max` characters (on a word when it can). */
function clean(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  // Tags inside a name ("<b>Bike</b>") are dropped, then the text is one line.
  const text = decode(value.replace(/<[^>]*>/g, ' ')).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!text) return null;
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const space = cut.lastIndexOf(' ');
  return (space > max * 0.6 ? cut.slice(0, space) : cut).trim();
}

function toCents(value: unknown, currency: string | null): number | null {
  const text = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : '';
  // "129.00", "129", "1,299.00" (Shopify), "129,00" (some European shops).
  const plain = /^\d{1,3}(,\d{3})+(\.\d+)?$/.test(text) ? text.replace(/,/g, '') : text.replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(plain)) return null;
  const n = Number(plain);
  if (!Number.isFinite(n) || n < 0 || n > 999_999_999) return null;
  return currency && NO_CENTS.has(currency) ? Math.round(n) : Math.round(n * 100);
}

function toCurrency(value: unknown): string | null {
  return typeof value === 'string' && /^[A-Za-z]{3}$/.test(value.trim()) ? value.trim().toUpperCase() : null;
}

/** An https image address, made absolute from the page's own address. */
function imageUrl(value: unknown, base: URL): string | null {
  const raw = typeof value === 'string' ? value : value && typeof value === 'object' ? ((value as Record<string, unknown>).url ?? (value as Record<string, unknown>).contentUrl) : null;
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try {
    const url = new URL(decode(raw.trim()), base);
    if (url.protocol === 'http:' && url.hostname === base.hostname) url.protocol = 'https:';
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    const out = url.toString();
    return out.length <= URL_MAX ? out : null;
  } catch {
    return null;
  }
}

const asArray = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]);
const isType = (node: Record<string, unknown>, type: string) => asArray(node['@type']).some((t) => typeof t === 'string' && t.toLowerCase() === type.toLowerCase());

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
    .filter((b) => /type\s*=\s*["']?application\/ld\+json/i.test(b.tag))
    .slice(0, LD_SCRIPTS_MAX)
    .map((b) => b.body);

/** Every JSON object in the page's `application/ld+json` scripts, `@graph`s and nesting opened up. */
function ldNodes(html: string): Record<string, unknown>[] {
  const nodes: Record<string, unknown>[] = [];
  const scripts = ldScripts(html);
  const walk = (v: unknown, depth: number) => {
    if (depth > 6 || nodes.length > 200) return;
    if (Array.isArray(v)) return v.forEach((x) => walk(x, depth + 1));
    if (!v || typeof v !== 'object') return;
    const o = v as Record<string, unknown>;
    nodes.push(o);
    if (o['@graph']) walk(o['@graph'], depth + 1);
    // A ProductGroup's variants are Products too.
    if (o.hasVariant) walk(o.hasVariant, depth + 1);
  };
  for (const body of scripts) {
    try {
      walk(JSON.parse(decode((body ?? '').trim().replace(/^<!--|-->$/g, ''))), 0);
    } catch {
      // A broken block: the next source fills in.
    }
  }
  return nodes;
}

function fromJsonLd(html: string, base: URL): Partial<PagePreview> {
  const product = ldNodes(html).find((n) => isType(n, 'Product') || isType(n, 'ProductGroup'));
  if (!product) return {};
  const offers = asArray(product.offers).flatMap((o) => (o && typeof o === 'object' ? asArray((o as Record<string, unknown>).offers).concat([o]) : []));
  let price: number | null = null;
  let currency: string | null = null;
  for (const o of offers) {
    const offer = o as Record<string, unknown>;
    const spec = asArray(offer.priceSpecification)[0] as Record<string, unknown> | undefined;
    const c = toCurrency(offer.priceCurrency) ?? toCurrency(spec?.priceCurrency);
    const p = toCents(offer.price ?? offer.lowPrice ?? spec?.price, c);
    if (p !== null) {
      price = p;
      currency = c;
      break;
    }
  }
  const seller = offers.map((o) => (o as Record<string, unknown>).seller).find(Boolean);
  return {
    name: clean(product.name, NAME_MAX),
    price_cents: price,
    currency: price === null ? null : currency,
    shop_name: clean(seller && typeof seller === 'object' ? (seller as Record<string, unknown>).name : null, SHOP_MAX),
    images: asArray(product.image).map((i) => imageUrl(i, base)).filter((u): u is string => u !== null),
  };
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
    const attr = (name: string) => new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag);
    const key = attr('property') ?? attr('name') ?? attr('itemprop');
    const content = attr('content');
    const k = key?.[1] ?? key?.[2] ?? key?.[3];
    const c = content?.[1] ?? content?.[2] ?? content?.[3];
    if (k && c !== undefined) out.push({ key: k.toLowerCase(), content: c });
  }
  return out;
}

function fromOpenGraph(html: string, base: URL): Partial<PagePreview> {
  const all = metas(html);
  const first = (...keys: string[]) => keys.map((k) => all.find((m) => m.key === k)?.content).find((v) => v !== undefined);
  const currency = toCurrency(first('product:price:currency', 'og:price:currency', 'pricecurrency'));
  const price = toCents(first('product:price:amount', 'og:price:amount', 'price'), currency);
  return {
    name: clean(first('og:title', 'twitter:title'), NAME_MAX),
    price_cents: price,
    currency: price === null ? null : currency,
    shop_name: clean(first('og:site_name', 'application-name'), SHOP_MAX),
    images: all
      .filter((m) => m.key === 'og:image' || m.key === 'og:image:secure_url' || m.key === 'og:image:url' || m.key === 'twitter:image')
      .map((m) => imageUrl(m.content, base))
      .filter((u): u is string => u !== null),
  };
}

function fromTitle(html: string): Partial<PagePreview> {
  const title = blocks(html, /<title\b/gi, '</title>', 1)[0]?.body;
  return { name: clean(title, NAME_MAX) };
}

/** "lepetitatelier.com" from https://www.lepetitatelier.com/…: the shop when the page doesn't say. */
const hostName = (url: URL) => url.hostname.replace(/^www\./, '').slice(0, SHOP_MAX);

/** FR-004: the product the page shows. `url` is the page's final address (after redirects). */
export function readPage(html: string, url: URL): PagePreview {
  const sources = [fromJsonLd(html, url), fromOpenGraph(html, url), fromTitle(html)];
  const pick = <K extends keyof PagePreview>(key: K) => sources.map((s) => s[key]).find((v) => v !== undefined && v !== null) ?? null;
  const priced = sources.find((s) => s.price_cents !== undefined && s.price_cents !== null);
  const images = [...new Set(sources.flatMap((s) => s.images ?? []))].slice(0, IMAGES_MAX);
  return {
    name: pick('name') as string | null,
    price_cents: priced?.price_cents ?? null,
    currency: priced?.currency ?? null,
    shop_name: (pick('shop_name') as string | null) ?? hostName(url),
    images,
  };
}

/** Nothing worth filling in: no name, no price, no photo. */
export const isEmpty = (p: PagePreview) => p.name === null && p.price_cents === null && p.images.length === 0;
