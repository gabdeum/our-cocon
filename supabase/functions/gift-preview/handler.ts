// Spec 107 FR-004, FR-010: POST /functions/v1/gift-preview, a member's token.
//   {op: 'preview', url}: the shop page's name, price, currency, shop and up to 8 photo addresses;
//   {op: 'photo', url}:   the bytes of the photo the member picked, so the app can resize it and
//                         store it in the family's folder (a browser can't read another site's image).
// The server fetches pages from outside, so every address is checked before each request: https on
// port 443 only, a public name whose every DNS answer is a public address, again on each redirect
// (at most 6); 9 s in all and 3 MB read at most. Nothing is stored. Kept free of Deno and npm imports
// so the tests run it with fake dependencies; index.ts wires the real ones.
//
// Spec 113: shops answer strangers differently, so a page that refuses, says nothing or takes too
// long is asked once more, as a browser would (still saying who we are). A shop's robot check is
// never answered: the item's name then comes from the address when it has one, and `unread` says why.
import { bearer, headers, json } from '../_shared/http.ts';
import { isChallenge, isEmpty, nameFromAddress, readPage, shopFromAddress, type PagePreview } from './page.ts';

const ABOUT = 'OurCocon/1.0; +https://ourcocon.com';
/** First as a link preview (shops let the ones messaging apps make through, and know their names), then as a browser. */
export const USER_AGENTS = [
  `Mozilla/5.0 (compatible; ${ABOUT}) facebookexternalhit/1.1 Facebot Twitterbot/1.0`,
  `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15 (${ABOUT})`,
] as const;
/** For everything, and for one of the two tries. */
export const TIMEOUT_MS = 9000;
export const TRY_MS = 5500;
/** Of a page: the rest is left unread (its head comes first). A bigger photo is refused. */
export const MAX_BYTES = 3 * 1024 * 1024;
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
export const MAX_REDIRECTS = 6;
const URL_MAX = 2048;

export type Failure = 'timeout' | 'blocked' | 'no_data';

export interface Deps {
  /** As the member: whether they may fetch one more page (or photo) this hour; null when the token isn't a member's. */
  allow: (jwt: string, photo: boolean) => Promise<boolean | null>;
  /** Every address the name resolves to (A and AAAA); [] when it doesn't resolve. */
  resolve: (hostname: string) => Promise<string[]>;
  /** One request, redirects not followed. */
  fetch: (url: string, init: RequestInit) => Promise<Response>;
}

// --- Which addresses are public --------------------------------------------------------------------

function ipv4(text: string): number[] | null {
  const parts = text.split('.');
  if (parts.length !== 4) return null;
  const n = parts.map((p) => (/^\d{1,3}$/.test(p) ? Number(p) : NaN));
  return n.every((x) => x >= 0 && x <= 255) ? n : null;
}

function privateV4([a = 0, b = 0, c = 0]: number[]): boolean {
  return (
    a === 0 || a === 10 || a === 127 || a >= 224 || // this network, private, loopback, multicast and reserved
    (a === 100 && b >= 64 && b <= 127) || // carrier-grade NAT
    (a === 169 && b === 254) || // link-local (cloud metadata)
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0 && (c === 0 || c === 2)) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113)
  );
}

/** The 8 groups of an IPv6 address, or null. */
function ipv6(text: string): number[] | null {
  let t = text.replace(/^\[|\]$/g, '').toLowerCase();
  if (t.includes('%')) return null;
  // A dotted IPv4 tail (::ffff:1.2.3.4) becomes two groups.
  const tail = /(\d+\.\d+\.\d+\.\d+)$/.exec(t);
  if (tail?.[1]) {
    const v4 = ipv4(tail[1]);
    if (!v4) return null;
    t = t.slice(0, -tail[1].length) + `${((v4[0] ?? 0) << 8 | (v4[1] ?? 0)).toString(16)}:${((v4[2] ?? 0) << 8 | (v4[3] ?? 0)).toString(16)}`;
  }
  const halves = t.split('::');
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(':') : [];
  const rest = halves.length === 2 ? (halves[1] ? halves[1].split(':') : []) : null;
  const groups = rest === null ? head : [...head, ...Array(8 - head.length - rest.length).fill('0'), ...rest];
  if (groups.length !== 8 || !groups.every((g) => /^[0-9a-f]{1,4}$/.test(g))) return null;
  return groups.map((g) => parseInt(g, 16));
}

function privateV6(g: number[]): boolean {
  const [g0 = 0, g1 = 0, g2 = 0, g3 = 0, g4 = 0, g5 = 0, g6 = 0, g7 = 0] = g;
  const v4 = [g6 >> 8, g6 & 255, g7 >> 8, g7 & 255];
  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0) {
    // IPv4-mapped (::ffff:a.b.c.d) is judged by its IPv4; ::, ::1 and the rest of ::/80 are refused.
    return g5 === 0xffff ? privateV4(v4) : true;
  }
  // IPv4-translated (::ffff:0:a.b.c.d) is judged by its IPv4 too.
  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0xffff && g5 === 0) return privateV4(v4);
  if (g0 === 0x64 && g1 === 0xff9b && g2 === 1) return true; // local-use NAT64
  if (g0 === 0x64 && g1 === 0xff9b) return privateV4(v4); // NAT64
  return (
    (g0 & 0xfe00) === 0xfc00 || // unique local
    (g0 & 0xffc0) === 0xfe80 || // link-local
    (g0 & 0xffc0) === 0xfec0 || // site-local (deprecated)
    (g0 & 0xff00) === 0xff00 || // multicast
    (g0 === 0x2001 && g1 === 0x0db8) || // documentation
    (g0 === 0x2001 && g1 < 0x0200) || // Teredo, benchmarking and other special ones
    g0 === 0x2002 || // 6to4 (wraps an IPv4 we can't vouch for)
    (g0 === 0x0100 && g1 === 0 && g2 === 0 && g3 === 0) // discard
  );
}

/** True for any address that isn't a plain public one; anything unreadable counts as private. */
export function isPrivateAddress(address: string): boolean {
  const v4 = ipv4(address);
  if (v4) return privateV4(v4);
  const v6 = ipv6(address);
  return v6 ? privateV6(v6) : true;
}

/** Why an address can't be fetched, before asking DNS: not https, another port, a password, a local name. */
function refuseUrl(url: URL): boolean {
  if (url.protocol !== 'https:' || (url.port !== '' && url.port !== '443') || url.username || url.password) return true;
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  if (ipv4(host) || host.startsWith('[')) return isPrivateAddress(host);
  // A name with no dot is the server's own network's (docker's "db", "kong"); and the local ones.
  return !host.includes('.') || /(^|\.)(localhost|local|internal|localdomain|home\.arpa)$/.test(host);
}

class Refused extends Error {
  constructor(
    readonly reason: Failure,
    /** Worth asking once more; never for an address we won't fetch, or a page that isn't there. */
    readonly again = true,
  ) {
    super(reason);
  }
}

/** Checks the address and every DNS answer for its name. */
async function check(url: URL, deps: Deps, signal: AbortSignal) {
  if (refuseUrl(url)) throw new Refused('blocked', false);
  const host = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (ipv4(host) || ipv6(host)) return;
  // DNS counts toward the time too.
  const timedOut = new Promise<never>((_resolve, reject) => {
    if (signal.aborted) reject(signal.reason);
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  });
  // Settled later (the page timing out after DNS answered) is no unhandled rejection.
  timedOut.catch(() => undefined);
  const addresses = await Promise.race([deps.resolve(host), timedOut]);
  if (addresses.length === 0 || addresses.some(isPrivateAddress)) throw new Refused('blocked', false);
}

/** Only what advertisers added to follow a click: the page is the same without them. */
const TRACKING = /^(utm_\w+|epik|gclid|gbraid|wbraid|gad_\w+|dclid|fbclid|msclkid|ttclid|twclid|igshid|igsh|srsltid|mc_[ce]id|_gl|_ga)$/i;
function withoutTracking(url: URL): URL {
  const out = new URL(url);
  for (const key of [...out.searchParams.keys()]) if (TRACKING.test(key)) out.searchParams.delete(key);
  out.hash = '';
  return out;
}

/** The language the address is in ("/fr/", "shop.es"), else English: some shops redirect without one. */
function languageOf(url: URL): string {
  const code = /^\/(?:[a-z]{2}[-_/])?(fr|es|en)(?:[-_/]|$)/i.exec(url.pathname)?.[1] ?? /\.(fr|es)$/i.exec(url.hostname)?.[1] ?? 'en';
  const lang = code.toLowerCase();
  return lang === 'en' ? 'en-US,en;q=0.9,fr;q=0.6,es;q=0.5' : `${lang}-${lang.toUpperCase()},${lang};q=0.9,en;q=0.6`;
}

/** Cookies a shop sets while redirecting, given back to that same host only, and forgotten after. */
class Cookies {
  private readonly byHost = new Map<string, Map<string, string>>();
  keep(url: URL, response: Response) {
    for (const line of response.headers.getSetCookie?.() ?? []) {
      const m = /^\s*([^=;\s]+)=([^;]*)/.exec(line);
      if (!m?.[1] || line.length > 4096) continue;
      const jar = this.byHost.get(url.hostname) ?? new Map<string, string>();
      if (jar.size < 30) jar.set(m[1], m[2] ?? '');
      this.byHost.set(url.hostname, jar);
    }
  }
  for(url: URL): Record<string, string> {
    const jar = this.byHost.get(url.hostname);
    return jar?.size ? { Cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') } : {};
  }
}

/** GET `start`, following at most 6 redirects, each checked; the final response and its address. */
async function fetchChecked(start: URL, accept: string, userAgent: string, deps: Deps, signal: AbortSignal): Promise<{ response: Response; url: URL }> {
  let url = start;
  const cookies = new Cookies();
  for (let hop = 0; ; hop++) {
    await check(url, deps, signal);
    const response = await deps.fetch(url.toString(), {
      method: 'GET',
      redirect: 'manual',
      signal,
      headers: { 'User-Agent': userAgent, Accept: accept, 'Accept-Language': languageOf(url), ...cookies.for(url) },
    });
    if (response.status < 300 || response.status >= 400) return { response, url };
    cookies.keep(url, response);
    await response.body?.cancel();
    const location = response.headers.get('location');
    if (!location || hop >= MAX_REDIRECTS) throw new Refused('no_data');
    try {
      url = new URL(location, url);
    } catch {
      throw new Refused('no_data');
    }
    // Shops still send people through http on the way to https: never fetched, so asked for as https.
    if (url.protocol === 'http:' && url.port === '') url.protocol = 'https:';
  }
}

/** The body's first `max` bytes; more is cut off (`cut`), or refused. */
async function readCapped(response: Response, max: number, more: 'cut' | 'refuse'): Promise<Uint8Array> {
  const declared = Number(response.headers.get('content-length') ?? '');
  if (more === 'refuse' && Number.isFinite(declared) && declared > max) {
    await response.body?.cancel();
    throw new Refused('blocked', false);
  }
  if (!response.body) return new Uint8Array();
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const room = max - size;
    if (value.byteLength > room) {
      await reader.cancel();
      if (more === 'refuse') throw new Refused('blocked', false);
      chunks.push(value.subarray(0, room));
      size = max;
      break;
    }
    size += value.byteLength;
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.byteLength;
  }
  return out;
}

/** What the bytes are, whatever the shop's server calls them; null for anything that isn't a photo. */
function imageType(b: Uint8Array): string | null {
  const text = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b[0] === 0x89 && text(1, 4) === 'PNG') return 'image/png';
  if (text(0, 4) === 'GIF8') return 'image/gif';
  if (text(0, 4) === 'RIFF' && text(8, 12) === 'WEBP') return 'image/webp';
  if (text(4, 8) === 'ftyp' && /^avi[fs]$/.test(text(8, 12))) return 'image/avif';
  return null;
}

/** The page's own charset: its header's, else its `<meta charset>`'s. */
function charsetOf(type: string, bytes: Uint8Array): string {
  const head = () => new TextDecoder('latin1').decode(bytes.subarray(0, 2048));
  const name = /charset\s*=\s*"?([\w-]+)/i.exec(type)?.[1] ?? /<meta[^>]{0,200}charset\s*=\s*["']?([\w-]+)/i.exec(head())?.[1] ?? 'utf-8';
  try {
    new TextDecoder(name);
    return name;
  } catch {
    return 'utf-8';
  }
}

function base64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/** What a shop answers a stranger it won't serve; a page that isn't there is only `no_data`. */
const refusal = (status: number) => (status === 404 || status === 410 ? new Refused('no_data', false) : new Refused([401, 403, 405, 406, 418, 429, 451, 503].includes(status) ? 'blocked' : 'no_data'));

async function readShop(url: URL, userAgent: string, deps: Deps, signal: AbortSignal): Promise<PagePreview> {
  const { response, url: final } = await fetchChecked(url, 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.1', userAgent, deps, signal);
  const type = (response.headers.get('content-type') ?? '').toLowerCase();
  if (!response.ok || (type && !/^(text\/html|application\/xhtml\+xml)/.test(type))) {
    await response.body?.cancel();
    throw response.ok ? new Refused('no_data') : refusal(response.status);
  }
  const bytes = await readCapped(response, MAX_BYTES, 'cut');
  const html = new TextDecoder(charsetOf(type, bytes)).decode(bytes);
  const page = readPage(html, final);
  if (isChallenge(html, page)) throw new Refused('blocked');
  if (isEmpty(page)) throw new Refused('no_data');
  return page;
}

async function readPhoto(url: URL, userAgent: string, deps: Deps, signal: AbortSignal): Promise<{ type: string; data: string }> {
  // JPEG asked for: a shop that picks the format itself would send one the app or an assistant can't store.
  const { response } = await fetchChecked(url, 'image/jpeg,image/png;q=0.8,*/*;q=0.1', userAgent, deps, signal);
  if (!response.ok) {
    await response.body?.cancel();
    throw refusal(response.status);
  }
  const bytes = await readCapped(response, MAX_PHOTO_BYTES, 'refuse');
  const type = imageType(bytes);
  if (!type) throw new Refused('no_data');
  return { type, data: base64(bytes) };
}

/** Why a try failed. A connection refused, a bad certificate: the page can't be read. */
function reasonOf(e: unknown, signal: AbortSignal): Refused {
  if (e instanceof Refused) return e;
  return new Refused(signal.aborted || (e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError')) ? 'timeout' : 'no_data');
}

/** `work` as each of USER_AGENTS until one gives something `enough`; else the best it got, or why not. */
async function twice<T>(work: (userAgent: string, signal: AbortSignal) => Promise<T>, enough: (value: T) => boolean, better: (a: T, b: T) => T): Promise<T | Refused> {
  const until = Date.now() + TIMEOUT_MS;
  let best: T | null = null;
  let failed: Refused | null = null;
  for (const userAgent of USER_AGENTS) {
    const left = Math.min(TRY_MS, until - Date.now());
    if (left < 500) break;
    // DNS, redirects and the body, all within the try.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new DOMException('gift-preview timed out', 'TimeoutError')), left);
    try {
      const value = await work(userAgent, controller.signal);
      best = best === null ? value : better(best, value);
      if (enough(best)) break;
    } catch (e) {
      const why = reasonOf(e, controller.signal);
      // "Blocked" says more than what the other try met.
      if (failed?.reason !== 'blocked') failed = why;
      if (!why.again) {
        failed = why;
        break;
      }
    } finally {
      clearTimeout(timer);
    }
  }
  return best ?? failed ?? new Refused('timeout');
}

/** How much of name, price and photo a page gave. */
const found = (p: PagePreview) => Number(p.name !== null) + Number(p.price_cents !== null) + Number(p.images.length > 0);

async function run(op: 'preview' | 'photo', url: URL, deps: Deps): Promise<Response> {
  if (op === 'photo') {
    const photo = await twice((ua, signal) => readPhoto(url, ua, deps, signal), () => true, (a) => a);
    return json(200, photo instanceof Refused ? { status: 'failed', reason: photo.reason } : { status: 'ok', ...photo });
  }
  const page = await twice((ua, signal) => readShop(withoutTracking(url), ua, deps, signal), (p) => found(p) >= 2, (a, b) => (found(b) > found(a) ? b : a));
  if (!(page instanceof Refused)) return json(200, { status: 'ok', preview: page });
  const name = page.again ? nameFromAddress(url) : null;
  if (name === null) return json(200, { status: 'failed', reason: page.reason });
  const preview: PagePreview = { name, price_cents: null, currency: null, shop_name: shopFromAddress(url), images: [] };
  return json(200, { status: 'ok', preview, unread: page.reason });
}

export async function handle(request: Request, deps: Deps): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (request.method !== 'POST') return json(405, { status: 'method_not_allowed' });
  const jwt = bearer(request);
  if (!jwt) return json(401, { status: 'unauthorized' });
  const body: unknown = await request.json().catch(() => null);
  const { op, url } = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  if ((op !== 'preview' && op !== 'photo') || typeof url !== 'string' || url.length > URL_MAX) return json(400, { status: 'bad_request' });
  let target: URL;
  try {
    target = new URL(url);
  } catch {
    return json(400, { status: 'bad_request' });
  }
  let allowed: boolean | null;
  try {
    allowed = await deps.allow(jwt, op === 'photo');
  } catch {
    return json(500, { status: 'error' });
  }
  if (allowed === null) return json(401, { status: 'unauthorized' });
  if (!allowed) return json(429, { status: 'too_many' });
  return run(op, target, deps);
}
