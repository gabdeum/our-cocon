// Spec 095 FR-009: checks a JWS signed by the App Store (a StoreKit 2 transaction, renewal info, or an
// App Store Server Notification) as Apple's App Store Server Library does, with Web Crypto only:
// Apple's own library needs Node's X509Certificate, which Supabase's Edge runtime lacks.
//
// The header's x5c holds three certificates: Apple's leaf, Apple's intermediate, and the root, which
// must be exactly the root we hold (Apple Root CA - G3). Each is checked against the next (signature,
// issuer, CA rights, dates at the payload's signedDate) and carries Apple's marker extensions; then
// the leaf's key checks the JWS signature. Apple's OCSP revocation check is not made (032-later).
//
// Kept free of Deno and npm imports so the tests run it as is.

/** One DER element: its tag, where its content starts and ends, and where the element ends. */
interface Tlv {
  tag: number;
  start: number;
  end: number;
  next: number;
  /** The whole element, header included. */
  header: number;
}

function tlv(bytes: Uint8Array, at: number, limit = bytes.length): Tlv {
  if (at + 2 > limit) throw new Error('der');
  const tag = bytes[at]!;
  let length = bytes[at + 1]!;
  let start = at + 2;
  if (length & 0x80) {
    const count = length & 0x7f;
    if (count < 1 || count > 4 || start + count > limit) throw new Error('der');
    length = 0;
    for (let i = 0; i < count; i++) length = length * 256 + bytes[start + i]!;
    start += count;
  }
  const end = start + length;
  if (end > limit) throw new Error('der');
  return { tag, start, end, next: end, header: at };
}

/** The elements inside a constructed element. */
function children(bytes: Uint8Array, parent: Tlv): Tlv[] {
  const out: Tlv[] = [];
  for (let at = parent.start; at < parent.end; ) {
    const child = tlv(bytes, at, parent.end);
    out.push(child);
    at = child.next;
  }
  return out;
}

function oid(bytes: Uint8Array, t: Tlv): string {
  if (t.tag !== 0x06 || t.end <= t.start) throw new Error('der');
  const first = bytes[t.start]!;
  const parts = [Math.floor(Math.min(first, 80) / 40), first - Math.floor(Math.min(first, 80) / 40) * 40];
  let value = 0;
  for (let i = t.start + 1; i < t.end; i++) {
    value = value * 128 + (bytes[i]! & 0x7f);
    if (!(bytes[i]! & 0x80)) {
      parts.push(value);
      value = 0;
    }
  }
  return parts.join('.');
}

function time(bytes: Uint8Array, t: Tlv): number {
  const s = new TextDecoder().decode(bytes.subarray(t.start, t.end));
  const m = t.tag === 0x17 ? /^(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)Z$/.exec(s) : t.tag === 0x18 ? /^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)Z$/.exec(s) : null;
  if (!m) throw new Error('der');
  let year = Number(m[1]);
  if (t.tag === 0x17) year += year < 50 ? 2000 : 1900;
  return Date.UTC(year, Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6]));
}

const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);

const CURVES: Record<string, { name: 'P-256' | 'P-384'; size: number }> = {
  '1.2.840.10045.3.1.7': { name: 'P-256', size: 32 },
  '1.3.132.0.34': { name: 'P-384', size: 48 },
};
const HASHES: Record<string, 'SHA-256' | 'SHA-384'> = { '1.2.840.10045.4.3.2': 'SHA-256', '1.2.840.10045.4.3.3': 'SHA-384' };
const BASIC_CONSTRAINTS = '2.5.29.19';
/** Apple's marker extensions (as the App Store Server Library checks them). */
export const APPLE_LEAF_OID = '1.2.840.113635.100.6.11.1';
export const APPLE_INTERMEDIATE_OID = '1.2.840.113635.100.6.2.1';

interface Certificate {
  der: Uint8Array;
  tbs: Uint8Array;
  hash: 'SHA-256' | 'SHA-384';
  /** The certificate's signature (DER ECDSA). */
  signature: Uint8Array;
  issuer: Uint8Array;
  subject: Uint8Array;
  notBefore: number;
  notAfter: number;
  spki: Uint8Array;
  curve: { name: 'P-256' | 'P-384'; size: number };
  isCa: boolean;
  extensions: Set<string>;
}

export function parseCertificate(der: Uint8Array): Certificate {
  const cert = tlv(der, 0);
  if (cert.tag !== 0x30 || cert.next !== der.length) throw new Error('der');
  const [tbsT, algT, sigT] = children(der, cert);
  if (!tbsT || !algT || !sigT || sigT.tag !== 0x03) throw new Error('der');
  const hash = HASHES[oid(der, children(der, algT)[0]!)];
  if (!hash) throw new Error('algorithm');
  let parts = children(der, tbsT);
  if (parts[0]?.tag === 0xa0) parts = parts.slice(1);
  const [, , issuerT, validityT, subjectT, spkiT, ...rest] = parts;
  if (!issuerT || !validityT || !subjectT || !spkiT) throw new Error('der');
  const [notBeforeT, notAfterT] = children(der, validityT);
  const [spkiAlgT] = children(der, spkiT);
  const [, curveT] = children(der, spkiAlgT!);
  const curve = CURVES[oid(der, curveT!)];
  if (!curve) throw new Error('curve');
  const extensions = new Set<string>();
  let isCa = false;
  const extsT = rest.find((t) => t.tag === 0xa3);
  if (extsT) {
    for (const ext of children(der, children(der, extsT)[0]!)) {
      const fields = children(der, ext);
      const id = oid(der, fields[0]!);
      extensions.add(id);
      if (id === BASIC_CONSTRAINTS) {
        const value = fields[fields.length - 1]!;
        const seq = tlv(der, value.start, value.end);
        const first = children(der, seq)[0];
        isCa = first?.tag === 0x01 && der[first.start] !== 0;
      }
    }
  }
  return {
    der,
    tbs: der.subarray(tbsT.header, tbsT.end),
    hash,
    // A BIT STRING: its first byte is the count of unused bits (0).
    signature: der.subarray(sigT.start + 1, sigT.end),
    issuer: der.subarray(issuerT.header, issuerT.end),
    subject: der.subarray(subjectT.header, subjectT.end),
    notBefore: time(der, notBeforeT!),
    notAfter: time(der, notAfterT!),
    spki: der.subarray(spkiT.header, spkiT.end),
    curve,
    isCa,
    extensions,
  };
}

/** DER ECDSA (SEQUENCE { r, s }) to the raw r ‖ s Web Crypto verifies. */
function rawSignature(der: Uint8Array, size: number): Uint8Array {
  const seq = tlv(der, 0);
  const [r, s] = children(der, seq);
  if (!r || !s) throw new Error('der');
  const out = new Uint8Array(size * 2);
  for (const [i, part] of [r, s].entries()) {
    let bytes = der.subarray(part.start, part.end);
    while (bytes.length > size && bytes[0] === 0) bytes = bytes.subarray(1);
    if (bytes.length > size) throw new Error('der');
    out.set(bytes, size * (i + 1) - bytes.length);
  }
  return out;
}

async function signedBy(child: Certificate, parent: Certificate): Promise<boolean> {
  const key = await crypto.subtle.importKey('spki', parent.spki, { name: 'ECDSA', namedCurve: parent.curve.name }, false, ['verify']);
  return crypto.subtle.verify({ name: 'ECDSA', hash: child.hash }, key, rawSignature(child.signature, parent.curve.size), child.tbs);
}

const fromBase64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const fromBase64Url = (s: string) => fromBase64(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4));

/**
 * The JWS's payload if Apple signed it, else null. `root` is the trusted root certificate (DER);
 * `now` is only used when the payload has no signedDate.
 */
export async function verifyAppleJws(jws: string, root: Uint8Array, now = Date.now()): Promise<Record<string, unknown> | null> {
  try {
    const [h, p, s, extra] = jws.split('.');
    if (!h || !p || !s || extra !== undefined) return null;
    const header = JSON.parse(new TextDecoder().decode(fromBase64Url(h))) as { alg?: unknown; x5c?: unknown };
    if (header.alg !== 'ES256' || !Array.isArray(header.x5c) || header.x5c.length !== 3 || !header.x5c.every((c) => typeof c === 'string')) return null;
    const payload = JSON.parse(new TextDecoder().decode(fromBase64Url(p))) as Record<string, unknown>;
    const [leaf, intermediate, top] = (header.x5c as string[]).map((c) => parseCertificate(fromBase64(c)));
    if (!leaf || !intermediate || !top || !same(top.der, root)) return null;
    if (!leaf.extensions.has(APPLE_LEAF_OID) || !intermediate.extensions.has(APPLE_INTERMEDIATE_OID)) return null;
    if (!intermediate.isCa || !top.isCa || leaf.isCa) return null;
    if (!same(leaf.issuer, intermediate.subject) || !same(intermediate.issuer, top.subject)) return null;
    // As Apple's library: the certificates must have been valid when Apple signed the payload.
    const at = typeof payload.signedDate === 'number' ? payload.signedDate : now;
    if ([leaf, intermediate, top].some((c) => at < c.notBefore || at > c.notAfter)) return null;
    if (!(await signedBy(intermediate, top)) || !(await signedBy(leaf, intermediate))) return null;
    if (leaf.curve.name !== 'P-256') return null;
    const key = await crypto.subtle.importKey('spki', leaf.spki, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, fromBase64Url(s), new TextEncoder().encode(`${h}.${p}`));
    return ok ? payload : null;
  } catch {
    return null;
  }
}
