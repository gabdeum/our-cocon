// Spec 095 FR-009: the family subscription bought in the iPhone app.
//
// POST /functions/v1/app-store/verify (a member's own token; assistants refused): the app sends the
// signed transaction StoreKit gave it after a purchase or Restore purchases. Its signature is checked
// against Apple's root (production first, then sandbox: App Review buys in the sandbox against prod),
// it must carry the caller's user id (`appAccountToken`), and its current state comes from Apple's
// App Store Server API. Then the subscription is saved for the caller's family.
//
// POST /functions/v1/app-store/notifications: App Store Server Notifications v2, from Apple. Nothing is
// written unless the payload's signature chain leads to Apple's root (SC-005). The family is the
// subscriber's (`appAccountToken`), so a renewal follows them to the family they're in now.
//
// Kept free of Deno and npm imports so the tests run it with fake dependencies; index.ts wires the
// real ones (apple.ts: Apple's signatures checked with Web Crypto, and the App Store Server API).
import { bearer, headers, json } from '../_shared/http.ts';

export type Environment = 'production' | 'sandbox';
export type Status = 'active' | 'grace' | 'expired' | 'refunded' | 'revoked';

/** A verified signed transaction (JWSTransactionDecodedPayload), the fields we use. */
export interface Transaction {
  originalTransactionId: string;
  productId: string;
  appAccountToken?: string;
  environment: Environment;
  /** Milliseconds. */
  expiresDate?: number;
  revocationDate?: number;
  /** Apple: 0 another reason, 1 a problem in the app (refunds both). */
  revocationReason?: number;
  /** When Apple signed it (milliseconds). */
  signedDate?: number;
}

/** A verified signed renewal info (JWSRenewalInfoDecodedPayload), the fields we use. */
export interface RenewalInfo {
  gracePeriodExpiresDate?: number;
}

/** A verified notification (ResponseBodyV2DecodedPayload), the fields we use. */
export interface Notification {
  type: string;
  /** When Apple signed the notification (milliseconds): a retried older one never overwrites a newer state. */
  signedDate?: number;
  subtype?: string;
  transaction: Transaction | null;
  renewal: RenewalInfo | null;
}

export interface Recorded {
  family_id: string;
  new: boolean;
  days_into_free_time: number;
  /** False for a sandbox purchase outside a review family by someone not an app admin: saved, unlocks nothing. */
  counts: boolean;
  /** True when what Apple signed was older than the saved row (Apple's notification got there first): nothing changed, and `status`/`expires_at` say what is saved. */
  stale?: boolean;
  status?: Status;
  expires_at?: string | null;
}

/** The state that stands after a write: the saved one when ours was older. */
function standing(recorded: Recorded, state: { status: Status; expiresAt: number | null }): { status: Status; expiresAt: number | null } {
  if (!recorded.stale || !recorded.status) return state;
  return { status: recorded.status, expiresAt: recorded.expires_at ? Date.parse(recorded.expires_at) : null };
}

export interface Deps {
  /** The member behind a token, checked by Supabase Auth; null for anyone else (an assistant, a bad token). */
  member(jwt: string): Promise<string | null>;
  /** The transaction, if its signature leads to Apple's root; null otherwise. */
  verifyTransaction(jws: string): Promise<Transaction | null>;
  /** The notification, if its signature leads to Apple's root; null otherwise. */
  verifyNotification(signedPayload: string): Promise<Notification | null>;
  /**
   * The subscription's state now, from Apple's App Store Server API; null without the In-App Purchase
   * key (locally). Throws when Apple can't be reached: the app then says to try Restore in a minute.
   */
  currentState(originalTransactionId: string, environment: Environment): Promise<{ status: Status; expiresAt: number | null } | null>;
  /** `app_store_record` (service role). Null: no family to give it to, or older than what's saved. */
  record(row: { user: string | null; originalTransactionId: string; productId: string; environment: Environment; status: Status; expiresAt: number | null; signedAt: number | null }): Promise<Recorded | null>;
  /** The subscriber of a subscription already saved (a notification without an appAccountToken). */
  subscriberOf(originalTransactionId: string): Promise<string | null>;
  /** A server event to PostHog (never content). */
  track(userId: string | null, familyId: string, event: string, properties: Record<string, unknown>): Promise<void>;
  productId: string;
  now(): number;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const userOf = (token: string | undefined) => (token && UUID.test(token) ? token.toLowerCase() : null);

/** What a transaction alone says (when Apple's API can't be reached, and for notifications). */
export function stateOf(transaction: Transaction, now: number): { status: Status; expiresAt: number | null } {
  if (transaction.revocationDate !== undefined) return { status: 'refunded', expiresAt: transaction.revocationDate };
  const expiresAt = transaction.expiresDate ?? null;
  return { status: expiresAt !== null && expiresAt > now ? 'active' : 'expired', expiresAt };
}

/** FR-009: what each notification does to the subscription; null when it changes nothing we keep. */
export function fromNotification(n: Notification, now: number): { status: Status; expiresAt: number | null } | null {
  const t = n.transaction;
  if (!t) return null;
  switch (n.type) {
    case 'SUBSCRIBED':
    case 'DID_RENEW':
    case 'DID_CHANGE_RENEWAL_STATUS':
    case 'DID_CHANGE_RENEWAL_PREF':
    case 'RENEWAL_EXTENDED':
    case 'OFFER_REDEEMED':
      return stateOf(t, now);
    case 'DID_FAIL_TO_RENEW': {
      // With the billing grace period on (App Store Connect), access stays until it ends.
      const grace = n.renewal?.gracePeriodExpiresDate;
      if (n.subtype === 'GRACE_PERIOD' && grace !== undefined && grace > now) return { status: 'grace', expiresAt: grace };
      return { status: 'expired', expiresAt: t.expiresDate ?? null };
    }
    case 'EXPIRED':
    case 'GRACE_PERIOD_EXPIRED':
      return { status: 'expired', expiresAt: t.expiresDate ?? null };
    case 'REFUND':
      return { status: 'refunded', expiresAt: t.revocationDate ?? now };
    case 'REVOKE':
      return { status: 'revoked', expiresAt: t.revocationDate ?? now };
    default:
      return null;
  }
}

const ENDED: Partial<Record<Status, 'expired' | 'refunded' | 'revoked'>> = { expired: 'expired', refunded: 'refunded', revoked: 'revoked' };

async function verify(request: Request, deps: Deps): Promise<Response> {
  const token = bearer(request);
  if (!token) return json(401, { message: 'not_signed_in' });
  const user = await deps.member(token);
  if (!user) return json(403, { message: 'members_only' });
  let jws: unknown;
  try {
    jws = ((await request.json()) as { transaction?: unknown }).transaction;
  } catch {
    return json(400, { message: 'invalid' });
  }
  if (typeof jws !== 'string' || jws.length === 0 || jws.length > 20000) return json(400, { message: 'invalid' });
  const transaction = await deps.verifyTransaction(jws);
  if (!transaction || transaction.productId !== deps.productId) return json(400, { message: 'invalid' });
  // FR-008: bought by this person (the app sets appAccountToken = their user id).
  if (userOf(transaction.appAccountToken) !== user) return json(403, { message: 'not_yours' });
  // Apple's answer is the truth (a transaction sent again after a refund still reads as paid); only
  // without the key (locally) does the transaction's own date decide. Apple down: try again later.
  let state: { status: Status; expiresAt: number | null; signedAt: number | null };
  try {
    const fresh = await deps.currentState(transaction.originalTransactionId, transaction.environment);
    state = fresh ? { ...fresh, signedAt: deps.now() } : { ...stateOf(transaction, deps.now()), signedAt: transaction.signedDate ?? null };
  } catch {
    return json(503, { message: 'try_later' });
  }
  const recorded = await deps.record({ user, originalTransactionId: transaction.originalTransactionId, productId: transaction.productId, environment: transaction.environment, ...state });
  if (!recorded) return json(409, { message: 'no_family' });
  const now = standing(recorded, state);
  const live = recorded.counts && (now.status === 'active' || now.status === 'grace') && now.expiresAt !== null && now.expiresAt > deps.now();
  if (recorded.new && live) {
    await deps.track(user, recorded.family_id, 'subscription_started', { days_into_free_time: recorded.days_into_free_time, environment: transaction.environment }).catch(() => undefined);
  }
  return json(200, { status: now.status, active: live });
}

async function notifications(request: Request, deps: Deps): Promise<Response> {
  let signed: unknown;
  try {
    signed = ((await request.json()) as { signedPayload?: unknown }).signedPayload;
  } catch {
    return json(400, { message: 'invalid' });
  }
  if (typeof signed !== 'string' || signed.length === 0 || signed.length > 100000) return json(400, { message: 'invalid' });
  const n = await deps.verifyNotification(signed);
  // SC-005: a forged notification changes nothing.
  if (!n) return json(400, { message: 'invalid' });
  const change = fromNotification(n, deps.now());
  const t = n.transaction;
  if (!change || !t || t.productId !== deps.productId) return json(200, { status: 'ignored' });
  const user = userOf(t.appAccountToken) ?? (await deps.subscriberOf(t.originalTransactionId));
  const recorded = await deps.record({ user, originalTransactionId: t.originalTransactionId, productId: t.productId, environment: t.environment, ...change, signedAt: n.signedDate ?? null });
  if (recorded && !recorded.stale) {
    const ended = ENDED[change.status];
    if (ended && (n.type === 'EXPIRED' || n.type === 'GRACE_PERIOD_EXPIRED' || n.type === 'REFUND' || n.type === 'REVOKE')) {
      await deps.track(user, recorded.family_id, 'subscription_ended', { reason: ended }).catch(() => undefined);
    } else if (recorded.new && recorded.counts && change.status === 'active') {
      await deps.track(user, recorded.family_id, 'subscription_started', { days_into_free_time: recorded.days_into_free_time, environment: t.environment }).catch(() => undefined);
    }
  }
  return json(200, { status: 'saved' });
}

export async function handle(request: Request, deps: Deps): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (request.method !== 'POST') return json(405, { status: 'method_not_allowed' });
  const path = new URL(request.url).pathname.replace(/\/+$/, '');
  try {
    if (path.endsWith('/app-store/verify')) return await verify(request, deps);
    if (path.endsWith('/app-store/notifications')) return await notifications(request, deps);
  } catch {
    // Apple retries a notification that failed; the app says to try Restore purchases in a minute.
    return json(500, { message: 'failed' });
  }
  return json(404, { message: 'not_found' });
}
