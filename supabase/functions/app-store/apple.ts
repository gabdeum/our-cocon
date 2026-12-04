// Spec 095 FR-009: what the function asks of Apple. Signed payloads are checked with
// `verifyAppleJws` (Web Crypto: Apple's npm library needs Node APIs Supabase's Edge runtime lacks);
// a subscription's state now comes from the App Store Server API, signed in with the In-App
// Purchase key. Kept free of Deno and npm imports so the tests run it as is.
import { verifyAppleJws } from '../_shared/app-store-jws.ts';
import type { Deps, Environment, Status, Transaction } from './handler.ts';

export interface StoreConfig {
  /** Apple Root CA - G3 (DER); the tests pass their own. */
  root: Uint8Array;
  bundleId: string;
  /** The app's Apple ID: production payloads must name it (null until it's set: production refused). */
  appAppleId: number | null;
  /** The In-App Purchase key; null without it (locally): states then come from the payload alone. */
  key: { id: string; issuerId: string; privateKey: string } | null;
}

const ENVIRONMENTS: Record<string, Environment> = { Production: 'production', Sandbox: 'sandbox' };
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const str = (v: unknown) => (typeof v === 'string' && v.length > 0 ? v : undefined);

/** A verified transaction payload, for this app only; null otherwise. */
export function transactionOf(p: Record<string, unknown>, config: StoreConfig): Transaction | null {
  const environment = ENVIRONMENTS[String(p.environment)];
  const originalTransactionId = str(p.originalTransactionId);
  const productId = str(p.productId);
  if (!environment || !originalTransactionId || !productId || p.bundleId !== config.bundleId) return null;
  return {
    originalTransactionId,
    productId,
    appAccountToken: str(p.appAccountToken),
    environment,
    expiresDate: num(p.expiresDate),
    revocationDate: num(p.revocationDate),
    revocationReason: num(p.revocationReason),
    signedDate: num(p.signedDate),
  };
}

const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const text = (value: unknown) => base64url(new TextEncoder().encode(JSON.stringify(value)));

/** The App Store Server API's bearer token: an ES256 JWT signed with the In-App Purchase key (5 minutes). */
export async function serverToken(config: StoreConfig, now = Date.now()): Promise<string> {
  if (!config.key) throw new Error('no key');
  const der = Uint8Array.from(atob(config.key.privateKey.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '')), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const iat = Math.floor(now / 1000);
  const unsigned = `${text({ alg: 'ES256', kid: config.key.id, typ: 'JWT' })}.${text({ iss: config.key.issuerId, iat, exp: iat + 300, aud: 'appstoreconnect-v1', bid: config.bundleId })}`;
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(unsigned));
  return `${unsigned}.${base64url(new Uint8Array(signature))}`;
}

// Apple's subscription statuses: 1 active, 2 expired, 3 billing retry (no access: the grace period
// is over or off), 4 billing grace period, 5 revoked.
const STATUS: Record<number, Status> = { 1: 'active', 2: 'expired', 3: 'expired', 4: 'grace', 5: 'revoked' };

const HOSTS: Record<Environment, string> = { production: 'https://api.storekit.itunes.apple.com', sandbox: 'https://api.storekit-sandbox.itunes.apple.com' };

export function appleStore(config: StoreConfig, http: typeof fetch = fetch, now = () => Date.now()): Pick<Deps, 'verifyTransaction' | 'verifyNotification' | 'currentState'> {
  const verified = async (jws: unknown) => (typeof jws === 'string' ? verifyAppleJws(jws, config.root, now()) : null);
  // Production payloads must be for our app's Apple ID; sandbox ones may not carry it.
  const allowed = (environment: Environment, appAppleId: unknown) => environment === 'sandbox' || (config.appAppleId !== null && appAppleId === config.appAppleId);

  const verifyTransaction = async (jws: string) => {
    const p = await verified(jws);
    const t = p ? transactionOf(p, config) : null;
    return t && allowed(t.environment, p?.appAppleId ?? config.appAppleId) ? t : null;
  };

  return {
    verifyTransaction,
    verifyNotification: async (signedPayload) => {
      const p = await verified(signedPayload);
      const data = p?.data as Record<string, unknown> | undefined;
      if (!p || !data || data.bundleId !== config.bundleId) return null;
      const environment = ENVIRONMENTS[String(data.environment)];
      if (!environment || !allowed(environment, data.appAppleId)) return null;
      const t = data.signedTransactionInfo ? await verified(data.signedTransactionInfo) : null;
      const r = data.signedRenewalInfo ? await verified(data.signedRenewalInfo) : null;
      const transaction = t ? transactionOf(t, config) : null;
      // A transaction that doesn't check out spoils the whole notification.
      if ((data.signedTransactionInfo && !transaction) || (data.signedRenewalInfo && !r)) return null;
      return {
        type: String(p.notificationType ?? ''),
        subtype: str(p.subtype),
        signedDate: num(p.signedDate),
        transaction,
        renewal: r ? { gracePeriodExpiresDate: num(r.gracePeriodExpiresDate) } : null,
      };
    },
    currentState: async (originalTransactionId, environment) => {
      if (!config.key || !/^\d{1,20}$/.test(originalTransactionId)) return null;
      const response = await http(`${HOSTS[environment]}/inApps/v1/subscriptions/${originalTransactionId}`, {
        headers: { Authorization: `Bearer ${await serverToken(config, now())}` },
      });
      if (response.status === 404) return null;
      if (!response.ok) throw new Error(`App Store Server API answered ${response.status}`);
      const body = (await response.json()) as { data?: { lastTransactions?: { originalTransactionId?: string; status?: number; signedTransactionInfo?: string; signedRenewalInfo?: string }[] }[] };
      for (const group of body.data ?? []) {
        for (const last of group.lastTransactions ?? []) {
          if (last.originalTransactionId !== originalTransactionId) continue;
          const t = await verified(last.signedTransactionInfo);
          const transaction = t ? transactionOf(t, config) : null;
          if (!transaction) return null;
          if (transaction.revocationDate !== undefined) return { status: 'refunded' as const, expiresAt: transaction.revocationDate };
          const status = STATUS[Number(last.status)] ?? 'expired';
          if (status === 'grace') {
            const r = await verified(last.signedRenewalInfo);
            return { status, expiresAt: num(r?.gracePeriodExpiresDate) ?? transaction.expiresDate ?? null };
          }
          return { status, expiresAt: transaction.expiresDate ?? null };
        }
      }
      return null;
    },
  };
}
