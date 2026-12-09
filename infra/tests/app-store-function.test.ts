import { describe, expect, it, vi } from 'vitest';
import { fromNotification, handle, type Deps, type Notification, type Transaction } from '../../supabase/functions/app-store/handler';

// Spec 095 FR-009: the subscription bought in the iPhone app (fake Apple and database). The real
// signature checks are Apple's library (index.ts); here a forged payload is one it rejects (null).
const NOW = Date.parse('2026-12-04T12:00:00Z');
const DAY = 24 * 60 * 60 * 1000;
const ALEX = '0b0b0b0b-0000-4000-8000-00000000000a';
const FAMILY = 'f0f0f0f0-0000-4000-8000-000000000001';
const tx = (over: Partial<Transaction> = {}): Transaction => ({
  originalTransactionId: '2000000123',
  productId: 'cocon_family_monthly',
  appAccountToken: ALEX,
  environment: 'sandbox',
  expiresDate: NOW + 30 * DAY,
  ...over,
});
const deps = (over: Partial<Deps> = {}): Deps => ({
  productId: 'cocon_family_monthly',
  now: () => NOW,
  member: vi.fn(async (jwt: string) => (jwt === 'alex-token' ? ALEX : null)),
  verifyTransaction: vi.fn(async (jws: string) => (jws === 'signed-by-apple' ? tx() : null)),
  verifyNotification: vi.fn(async () => null),
  currentState: vi.fn(async () => ({ status: 'active' as const, expiresAt: NOW + 30 * DAY })),
  record: vi.fn(async () => ({ family_id: FAMILY, new: true, days_into_free_time: 31, counts: true })),
  subscriberOf: vi.fn(async () => null),
  track: vi.fn(async () => undefined),
  ...over,
});
const post = (path: string, body: unknown, token?: string) =>
  new Request(`http://kong:8000/functions/v1/app-store/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });

describe('/verify', () => {
  it('US2: saves the purchase for the subscriber, with the state Apple gives now', async () => {
    const d = deps();
    const res = await handle(post('verify', { transaction: 'signed-by-apple' }, 'alex-token'), d);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'active', active: true });
    expect(d.currentState).toHaveBeenCalledWith('2000000123', 'sandbox');
    expect(d.record).toHaveBeenCalledWith({ user: ALEX, originalTransactionId: '2000000123', productId: 'cocon_family_monthly', environment: 'sandbox', status: 'active', expiresAt: NOW + 30 * DAY, signedAt: NOW });
    expect(d.track).toHaveBeenCalledWith(ALEX, FAMILY, 'subscription_started', { days_into_free_time: 31, environment: 'sandbox' });
  });

  it('US3: Restore purchases of a subscription already saved: no new start', async () => {
    const d = deps({ record: vi.fn(async () => ({ family_id: FAMILY, new: false, days_into_free_time: 40, counts: true })) });
    expect((await handle(post('verify', { transaction: 'signed-by-apple' }, 'alex-token'), d)).status).toBe(200);
    expect(d.track).not.toHaveBeenCalled();
  });

  it("security review: when Apple's API can't be reached, nothing is saved (try again later)", async () => {
    const d = deps({ currentState: vi.fn(async () => Promise.reject(new Error('timeout'))) });
    const res = await handle(post('verify', { transaction: 'signed-by-apple' }, 'alex-token'), d);
    expect(res.status).toBe(503);
    expect(d.record).not.toHaveBeenCalled();
  });

  it("without the In-App Purchase key (locally), the transaction's own dates decide", async () => {
    const d = deps({ currentState: vi.fn(async () => null), verifyTransaction: vi.fn(async () => tx({ signedDate: NOW - 1000 })) });
    const res = await handle(post('verify', { transaction: 'signed-by-apple' }, 'alex-token'), d);
    expect(await res.json()).toEqual({ status: 'active', active: true });
    expect(d.record).toHaveBeenCalledWith(expect.objectContaining({ signedAt: NOW - 1000 }));
  });

  it('members only: no token, an assistant or a bad token is refused, before anything is checked', async () => {
    const d = deps();
    expect((await handle(post('verify', { transaction: 'signed-by-apple' }), d)).status).toBe(401);
    expect((await handle(post('verify', { transaction: 'signed-by-apple' }, 'assistant-token'), d)).status).toBe(403);
    expect(d.verifyTransaction).not.toHaveBeenCalled();
    expect(d.record).not.toHaveBeenCalled();
  });

  it("refuses a transaction Apple didn't sign, another product, or someone else's purchase", async () => {
    const d = deps();
    expect((await handle(post('verify', { transaction: 'forged' }, 'alex-token'), d)).status).toBe(400);
    const other = deps({ verifyTransaction: vi.fn(async () => tx({ productId: 'something_else' })) });
    expect((await handle(post('verify', { transaction: 'x' }, 'alex-token'), other)).status).toBe(400);
    const theirs = deps({ verifyTransaction: vi.fn(async () => tx({ appAccountToken: '0c0c0c0c-0000-4000-8000-00000000000c' })) });
    expect(await (await handle(post('verify', { transaction: 'x' }, 'alex-token'), theirs)).json()).toEqual({ message: 'not_yours' });
    expect(d.record).not.toHaveBeenCalled();
    expect(other.record).not.toHaveBeenCalled();
    expect(theirs.record).not.toHaveBeenCalled();
  });

  it("a tester's sandbox purchase is saved but unlocks nothing, and isn't tracked as a start", async () => {
    const d = deps({ record: vi.fn(async () => ({ family_id: FAMILY, new: true, days_into_free_time: 31, counts: false })) });
    const res = await handle(post('verify', { transaction: 'signed-by-apple' }, 'alex-token'), d);
    expect(await res.json()).toEqual({ status: 'active', active: false });
    expect(d.record).toHaveBeenCalled();
    expect(d.track).not.toHaveBeenCalled();
  });

  it("when Apple's notification saved the purchase first, the app still hears it's live", async () => {
    // The app's copy is older, so nothing changes; the saved row decides (seen on TestFlight, 9 Dec 2026).
    const saved = { family_id: FAMILY, new: false, days_into_free_time: 31, counts: true, stale: true, status: 'active' as const, expires_at: new Date(NOW + DAY).toISOString() };
    const d = deps({ currentState: vi.fn(async () => null), record: vi.fn(async () => saved) });
    const res = await handle(post('verify', { transaction: 'signed-by-apple' }, 'alex-token'), d);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'active', active: true });
    expect(d.track).not.toHaveBeenCalled();
  });

  it('a person without a Cocon has nothing to subscribe', async () => {
    const d = deps({ record: vi.fn(async () => null) });
    expect((await handle(post('verify', { transaction: 'signed-by-apple' }, 'alex-token'), d)).status).toBe(409);
  });
});

describe('/notifications', () => {
  const note = (type: string, over: Partial<Notification> = {}): Notification => ({ type, transaction: tx(), renewal: null, ...over });

  it('SC-005: a forged notification changes nothing', async () => {
    const d = deps();
    const res = await handle(post('notifications', { signedPayload: 'forged' }), d);
    expect(res.status).toBe(400);
    expect(d.record).not.toHaveBeenCalled();
  });

  it('an older notification changes nothing and tracks nothing', async () => {
    const saved = { family_id: FAMILY, new: false, days_into_free_time: 60, counts: true, stale: true, status: 'active' as const, expires_at: new Date(NOW + DAY).toISOString() };
    const d = deps({ verifyNotification: vi.fn(async () => note('EXPIRED', { transaction: tx({ expiresDate: NOW - DAY }) })), record: vi.fn(async () => saved) });
    expect((await handle(post('notifications', { signedPayload: 'p' }), d)).status).toBe(200);
    expect(d.track).not.toHaveBeenCalled();
  });

  it('US6: an expiry or a refund ends the subscription, and is tracked', async () => {
    const expired = deps({ verifyNotification: vi.fn(async () => note('EXPIRED', { transaction: tx({ expiresDate: NOW - DAY }) })), record: vi.fn(async () => ({ family_id: FAMILY, new: false, days_into_free_time: 60, counts: true })) });
    expect((await handle(post('notifications', { signedPayload: 'p' }), expired)).status).toBe(200);
    expect(expired.record).toHaveBeenCalledWith(expect.objectContaining({ user: ALEX, status: 'expired', expiresAt: NOW - DAY }));
    expect(expired.track).toHaveBeenCalledWith(ALEX, FAMILY, 'subscription_ended', { reason: 'expired' });

    const refund = deps({ verifyNotification: vi.fn(async () => note('REFUND', { signedDate: NOW, transaction: tx({ revocationDate: NOW }) })), record: vi.fn(async () => ({ family_id: FAMILY, new: false, days_into_free_time: 60, counts: true })) });
    await handle(post('notifications', { signedPayload: 'p' }), refund);
    expect(refund.record).toHaveBeenCalledWith(expect.objectContaining({ status: 'refunded', expiresAt: NOW, signedAt: NOW }));
    expect(refund.track).toHaveBeenCalledWith(ALEX, FAMILY, 'subscription_ended', { reason: 'refunded' });
  });

  it('a notification without the token finds the subscriber already saved (the renewal follows them)', async () => {
    const d = deps({ verifyNotification: vi.fn(async () => note('DID_RENEW', { transaction: tx({ appAccountToken: undefined }) })), subscriberOf: vi.fn(async () => ALEX) });
    await handle(post('notifications', { signedPayload: 'p' }), d);
    expect(d.record).toHaveBeenCalledWith(expect.objectContaining({ user: ALEX, status: 'active' }));
  });

  it("ignores Apple's test notification and other products", async () => {
    const test = deps({ verifyNotification: vi.fn(async () => ({ type: 'TEST', transaction: null, renewal: null })) });
    expect(await (await handle(post('notifications', { signedPayload: 'p' }), test)).json()).toEqual({ status: 'ignored' });
    const other = deps({ verifyNotification: vi.fn(async () => note('DID_RENEW', { transaction: tx({ productId: 'x' }) })) });
    await handle(post('notifications', { signedPayload: 'p' }), other);
    expect(test.record).not.toHaveBeenCalled();
    expect(other.record).not.toHaveBeenCalled();
  });

  it('answers 500 when saving fails, so Apple sends it again', async () => {
    const d = deps({ verifyNotification: vi.fn(async () => note('DID_RENEW')), record: vi.fn(async () => Promise.reject(new Error('db down'))) });
    expect((await handle(post('notifications', { signedPayload: 'p' }), d)).status).toBe(500);
  });
});

describe('what each notification does', () => {
  it.each([
    ['SUBSCRIBED', undefined, 'active'],
    ['DID_RENEW', undefined, 'active'],
    ['DID_CHANGE_RENEWAL_STATUS', 'AUTO_RENEW_DISABLED', 'active'],
    ['EXPIRED', 'VOLUNTARY', 'expired'],
    ['GRACE_PERIOD_EXPIRED', undefined, 'expired'],
    ['REFUND', undefined, 'refunded'],
    ['REVOKE', undefined, 'revoked'],
  ])('%s (%s) → %s', (type, subtype, status) => {
    const expires = type.includes('EXPIRED') ? NOW - DAY : NOW + DAY;
    expect(fromNotification({ type, subtype, transaction: tx({ expiresDate: expires }), renewal: null }, NOW)?.status).toBe(status);
  });

  it('a failed renewal keeps access during the billing grace period, then not', () => {
    expect(fromNotification({ type: 'DID_FAIL_TO_RENEW', subtype: 'GRACE_PERIOD', transaction: tx({ expiresDate: NOW - DAY }), renewal: { gracePeriodExpiresDate: NOW + 6 * DAY } }, NOW)).toEqual({ status: 'grace', expiresAt: NOW + 6 * DAY });
    expect(fromNotification({ type: 'DID_FAIL_TO_RENEW', transaction: tx({ expiresDate: NOW - DAY }), renewal: null }, NOW)?.status).toBe('expired');
  });
});
