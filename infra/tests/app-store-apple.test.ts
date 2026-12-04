import { generateKeyPairSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { appleStore, serverToken, type StoreConfig } from '../../supabase/functions/app-store/apple';

interface Fixtures {
  signedDate: number;
  root: string;
  otherRoot: string;
  transaction: string;
  renewal: string;
  notification: string;
  otherChain: string;
}

// Spec 095 FR-009: what the function reads from Apple's signed payloads and the App Store Server API
// (the fixtures' test chain stands in for Apple's; see app-store-jws.test.ts).
const f = JSON.parse(readFileSync(new URL('./fixtures/app-store-jws.json', import.meta.url), 'utf8')) as Fixtures;
const root = Uint8Array.from(Buffer.from(f.root, 'base64'));
const pem = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
const config = (over: Partial<StoreConfig> = {}): StoreConfig => ({ root, bundleId: 'com.ourcocon.app', appAppleId: 6700000000, key: { id: 'KEY1234567', issuerId: 'issuer-uuid', privateKey: pem }, ...over });
const now = () => f.signedDate + 1000;

describe('appleStore', () => {
  it("reads a purchase signed for our app", async () => {
    expect(await appleStore(config(), fetch, now).verifyTransaction(f.transaction)).toEqual({
      originalTransactionId: '2000000999',
      productId: 'cocon_family_monthly',
      appAccountToken: '0b0b0b0b-0000-4000-8000-00000000000a',
      environment: 'sandbox',
      expiresDate: f.signedDate + 30 * 86400000,
      revocationDate: undefined,
      revocationReason: undefined,
      signedDate: f.signedDate,
    });
  });

  it("refuses another app's purchase", async () => {
    expect(await appleStore(config({ bundleId: 'com.example.other' }), fetch, now).verifyTransaction(f.transaction)).toBeNull();
  });

  it('reads a notification, with its transaction and renewal info', async () => {
    expect(await appleStore(config(), fetch, now).verifyNotification(f.notification)).toMatchObject({
      type: 'DID_FAIL_TO_RENEW',
      subtype: 'GRACE_PERIOD',
      transaction: { originalTransactionId: '2000000999' },
      renewal: { gracePeriodExpiresDate: f.signedDate + 6 * 86400000 },
    });
    expect(await appleStore(config({ bundleId: 'com.example.other' }), fetch, now).verifyNotification(f.notification)).toBeNull();
  });

  it("asks the App Store Server API (sandbox host) for the state now, signed with the In-App Purchase key", async () => {
    const http = vi.fn(async () => Response.json({ data: [{ lastTransactions: [{ originalTransactionId: '2000000999', status: 4, signedTransactionInfo: f.transaction, signedRenewalInfo: f.renewal }] }] }));
    const state = await appleStore(config(), http as unknown as typeof fetch, now).currentState('2000000999', 'sandbox');
    expect(state).toEqual({ status: 'grace', expiresAt: f.signedDate + 6 * 86400000 });
    const [url, init] = http.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.storekit-sandbox.itunes.apple.com/inApps/v1/subscriptions/2000000999');
    const token = String((init.headers as Record<string, string>).Authorization).replace('Bearer ', '');
    const [header, claims] = token.split('.').slice(0, 2).map((p) => JSON.parse(Buffer.from(p, 'base64url').toString()) as Record<string, unknown>);
    expect(header).toEqual({ alg: 'ES256', kid: 'KEY1234567', typ: 'JWT' });
    expect(claims).toMatchObject({ iss: 'issuer-uuid', aud: 'appstoreconnect-v1', bid: 'com.ourcocon.app' });
  });

  it('throws when Apple answers with an error, so /verify asks to try again', async () => {
    const http = vi.fn(async () => new Response('down', { status: 503 }));
    await expect(appleStore(config(), http as unknown as typeof fetch, now).currentState('2000000999', 'sandbox')).rejects.toThrow();
  });

  it("without the key, or when Apple's answer doesn't check out, says nothing", async () => {
    const http = vi.fn(async () => Response.json({ data: [{ lastTransactions: [{ originalTransactionId: '2000000999', status: 1, signedTransactionInfo: 'forged' }] }] }));
    expect(await appleStore(config({ key: null }), http as unknown as typeof fetch, now).currentState('2000000999', 'sandbox')).toBeNull();
    expect(http).not.toHaveBeenCalled();
    expect(await appleStore(config(), http as unknown as typeof fetch, now).currentState('2000000999', 'sandbox')).toBeNull();
    expect(await appleStore(config(), http as unknown as typeof fetch, now).currentState('../admin', 'sandbox')).toBeNull();
  });

  it('serverToken needs the key', async () => {
    await expect(serverToken(config({ key: null }))).rejects.toThrow();
  });
});
