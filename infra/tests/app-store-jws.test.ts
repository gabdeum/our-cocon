import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { verifyAppleJws } from '../../supabase/functions/_shared/app-store-jws';
import { APPLE_ROOT_CA_G3 } from '../../supabase/functions/app-store/apple-root';

interface Fixtures {
  signedDate: number;
  root: string;
  otherRoot: string;
  transaction: string;
  renewal: string;
  notification: string;
  otherChain: string;
}

// Spec 095 FR-009, SC-005: the App Store's signatures, checked with Web Crypto. The fixtures are a
// throwaway chain shaped like Apple's (a P-384 root, an intermediate and a leaf with Apple's marker
// extensions), so a test can sign; the function itself trusts only Apple Root CA - G3.
const f = JSON.parse(readFileSync(new URL('./fixtures/app-store-jws.json', import.meta.url), 'utf8')) as Fixtures;
const der = (b64: string) => Uint8Array.from(Buffer.from(b64, 'base64'));
const root = der(f.root);
const [header, payload, signature] = f.transaction.split('.') as [string, string, string];

describe('verifyAppleJws', () => {
  it('returns the payload of a JWS signed through the chain to the trusted root', async () => {
    expect(await verifyAppleJws(f.transaction, root)).toMatchObject({ originalTransactionId: '2000000999', appAccountToken: '0b0b0b0b-0000-4000-8000-00000000000a' });
    const notification = await verifyAppleJws(f.notification, root);
    expect(notification).toMatchObject({ notificationType: 'DID_FAIL_TO_RENEW', subtype: 'GRACE_PERIOD' });
    expect(await verifyAppleJws((notification?.data as { signedRenewalInfo: string }).signedRenewalInfo, root)).toMatchObject({ gracePeriodExpiresDate: f.signedDate + 6 * 86400000 });
  });

  it("refuses the same JWS against Apple's root: only Apple's chain is trusted", async () => {
    expect(await verifyAppleJws(f.transaction, der(APPLE_ROOT_CA_G3))).toBeNull();
    expect(await verifyAppleJws(f.otherChain, der(f.otherRoot))).toBeNull();
  });

  it('refuses a changed payload or signature, and anything malformed', async () => {
    const changed = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(payload, 'base64url').toString()), appAccountToken: '0c0c0c0c-0000-4000-8000-00000000000c' })).toString('base64url');
    expect(await verifyAppleJws(`${header}.${changed}.${signature}`, root)).toBeNull();
    expect(await verifyAppleJws(`${header}.${payload}.${signature.slice(0, -4)}AAAA`, root)).toBeNull();
    for (const bad of ['', 'a.b', 'a.b.c', `${header}.${payload}`, `${header}.${payload}.${signature}.x`]) expect(await verifyAppleJws(bad, root)).toBeNull();
  });

  it('refuses a chain missing a certificate, or with the leaf and intermediate swapped', async () => {
    const h = JSON.parse(Buffer.from(header, 'base64url').toString()) as { alg: string; x5c: [string, string, string] };
    const withChain = (x5c: string[]) => `${Buffer.from(JSON.stringify({ ...h, x5c })).toString('base64url')}.${payload}.${signature}`;
    expect(await verifyAppleJws(withChain(h.x5c.slice(0, 2)), root)).toBeNull();
    expect(await verifyAppleJws(withChain([h.x5c[1], h.x5c[0], h.x5c[2]]), root)).toBeNull();
    const none = `${Buffer.from(JSON.stringify({ alg: 'none', x5c: h.x5c })).toString('base64url')}.${payload}.`;
    expect(await verifyAppleJws(none, root)).toBeNull();
  });

  it("Apple's root is the G3 certificate", () => {
    expect(Buffer.from(der(APPLE_ROOT_CA_G3)).toString('latin1')).toContain('Apple Root CA - G3');
  });
});
