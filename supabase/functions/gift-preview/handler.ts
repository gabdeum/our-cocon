// Spec 107 FR-004, FR-010: POST /functions/v1/gift-preview, a member's token.
//   {op: 'preview', url}: the shop page's name, price, currency, shop and up to 8 photo addresses;
//   {op: 'photo', url}:   the bytes of the photo the member picked, so the app can resize it and
//                         store it in the family's folder (a browser can't read another site's image).
// The server fetches pages from outside, so every address is checked before each request: https on
// port 443 only, a public name whose every DNS answer is a public address, again on each redirect
// (at most 3); 5 s in all and 2 MB at most. Nothing is stored. Kept free of Deno and npm imports so
// the tests run it with fake dependencies; index.ts wires the real ones.
import { bearer, headers, json } from '../_shared/http.ts';
import { isEmpty, readPage } from './page.ts';

export const USER_AGENT = 'OurCocon/1.0 (+https://ourcocon.com)';
export const TIMEOUT_MS = 5000;
export const MAX_BYTES = 2 * 1024 * 1024;
export const MAX_REDIRECTS = 3;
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
  constructor(readonly reason: Failure) {
    super(reason);
  }
}

/** Checks the address and every DNS answer for its name. */
async function check(url: URL, deps: Deps, signal: AbortSignal) {
  if (refuseUrl(url)) throw new Refused('blocked');
  const host = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (ipv4(host) || ipv6(host)) return;
  // DNS counts toward the 5 s too.
  const timedOut = new Promise<never>((_resolve, reject) => {
    if (signal.aborted) reject(signal.reason);
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  });
  // Settled later (the page timing out after DNS answered) is no unhandled rejection.
  timedOut.catch(() => undefined);
  const addresses = await Promise.race([deps.resolve(host), timedOut]);
  if (addresses.length === 0 || addresses.some(isPrivateAddress)) throw new Refused('blocked');
}

/** GET `start`, following at most 3 redirects, each checked; the final response and its address. */
async function fetchChecked(start: URL, accept: string, deps: Deps, signal: AbortSignal): Promise<{ response: Response; url: URL }> {
  let url = start;
  for (let hop = 0; ; hop++) {
    await check(url, deps, signal);
    const response = await deps.fetch(url.toString(), { method: 'GET', redirect: 'manual', signal, headers: { 'User-Agent': USER_AGENT, Accept: accept } });
    if (response.status < 300 || response.status >= 400) return { response, url };
    await response.body?.cancel();
    const location = response.headers.get('location');
    if (!location || hop >= MAX_REDIRECTS) throw new Refused('no_data');
    try {
      url = new URL(location, url);
    } catch {
      throw new Refused('no_data');
    }
  }
}

/** The body, at most 2 MB (a bigger one is refused, SC-002). */
async function readCapped(response: Response): Promise<Uint8Array> {
  const declared = Number(response.headers.get('content-length') ?? '');
  if (Number.isFinite(declared) && declared > MAX_BYTES) {
    await response.body?.cancel();
    throw new Refused('blocked');
  }
  if (!response.body) return new Uint8Array();
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BYTES) {
      await reader.cancel();
      throw new Refused('blocked');
    }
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

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'];

function charsetOf(type: string): string {
  const name = /charset\s*=\s*"?([\w-]+)/i.exec(type)?.[1]?.toLowerCase() ?? 'utf-8';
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

async function run(op: 'preview' | 'photo', url: URL, deps: Deps): Promise<Response> {
  // 5 s for everything: DNS, redirects and the body.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new DOMException('gift-preview timed out', 'TimeoutError')), TIMEOUT_MS);
  const signal = controller.signal;
  try {
    if (op === 'preview') {
      const { response, url: final } = await fetchChecked(url, 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.1', deps, signal);
      const type = (response.headers.get('content-type') ?? '').toLowerCase();
      if (!response.ok || !/^(text\/html|application\/xhtml\+xml)/.test(type)) {
        await response.body?.cancel();
        throw new Refused('no_data');
      }
      const html = new TextDecoder(charsetOf(type)).decode(await readCapped(response));
      const preview = readPage(html, final);
      if (isEmpty(preview)) throw new Refused('no_data');
      return json(200, { status: 'ok', preview });
    }
    const { response } = await fetchChecked(url, IMAGE_TYPES.join(','), deps, signal);
    const type = (response.headers.get('content-type') ?? '').toLowerCase().split(';')[0]?.trim() ?? '';
    if (!response.ok || !IMAGE_TYPES.includes(type)) {
      await response.body?.cancel();
      throw new Refused('no_data');
    }
    return json(200, { status: 'ok', type, data: base64(await readCapped(response)) });
  } catch (e) {
    if (e instanceof Refused) return json(200, { status: 'failed', reason: e.reason });
    if (signal.aborted || (e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError'))) return json(200, { status: 'failed', reason: 'timeout' });
    // A connection refused, a bad certificate: the page can't be read.
    return json(200, { status: 'failed', reason: 'no_data' });
  } finally {
    clearTimeout(timer);
  }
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
