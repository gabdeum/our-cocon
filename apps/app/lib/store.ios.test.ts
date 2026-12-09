// Spec 095 FR-008: buying on the iPhone never waits forever, and the waiting screen only goes up once
// Apple's sheet has closed with a purchase (seen on TestFlight: StoreKit sent no event, the button spun).
import { afterEach, describe, expect, it, vi } from 'vitest';

const iap = vi.hoisted(() => ({
  updated: null as ((p: unknown) => void) | null,
  requestPurchase: vi.fn(),
  finishTransaction: vi.fn(async () => undefined),
  getAvailablePurchases: vi.fn(async (): Promise<unknown[]> => []),
}));

vi.mock('expo-iap', () => ({
  ErrorCode: { UserCancelled: 'user-cancelled' },
  initConnection: vi.fn(async () => true),
  fetchProducts: vi.fn(async () => []),
  getAvailablePurchases: iap.getAvailablePurchases,
  deepLinkToSubscriptions: vi.fn(async () => undefined),
  finishTransaction: iap.finishTransaction,
  requestPurchase: iap.requestPurchase,
  purchaseUpdatedListener: (listener: (p: unknown) => void) => ((iap.updated = listener), { remove: () => (iap.updated = null) }),
  purchaseErrorListener: () => ({ remove: () => undefined }),
}));

const { createStore } = await import('./store.ios');

const purchase = { productId: 'cocon_family_monthly', purchaseToken: 'signed-by-apple' };
const client = (active: boolean) => ({ functions: { invoke: vi.fn(async () => ({ data: { active }, error: null })) } });

afterEach(() => {
  vi.useRealTimers();
  iap.requestPurchase.mockReset();
});

describe('iPhone store', () => {
  it("takes the purchase from Apple's own answer, then checks it with our server", async () => {
    iap.requestPurchase.mockResolvedValue(purchase);
    const c = client(true);
    const onChecking = vi.fn();
    expect(await createStore(c as never).buy('user-1', onChecking)).toBe('subscribed');
    expect(onChecking).toHaveBeenCalledOnce();
    expect(c.functions.invoke).toHaveBeenCalledWith('app-store/verify', expect.objectContaining({ body: { transaction: 'signed-by-apple' } }));
    expect(iap.finishTransaction).toHaveBeenCalled();
  });

  it('takes it from the event when the answer is empty', async () => {
    iap.requestPurchase.mockImplementation(async () => (iap.updated?.(purchase), null));
    expect(await createStore(client(true) as never).buy('user-1')).toBe('subscribed');
  });

  it("an Apple Account whose subscription another Cocon account bought: told apart, never finished", async () => {
    iap.requestPurchase.mockResolvedValue(purchase);
    iap.finishTransaction.mockClear();
    const c = { functions: { invoke: vi.fn(async () => ({ data: null, error: { context: { status: 403 } } })) } };
    expect(await createStore(c as never).buy('user-2')).toBe('otherAccount');
    expect(iap.finishTransaction).not.toHaveBeenCalled();
  });

  it('gives up when Apple sends nothing at all, without the waiting screen', async () => {
    vi.useFakeTimers();
    iap.requestPurchase.mockResolvedValue(null);
    const onChecking = vi.fn();
    const result = createStore(client(true) as never).buy('user-1', onChecking);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(await result).toBe('noPurchase');
    expect(onChecking).not.toHaveBeenCalled();
  });

  it('when this Apple Account already holds the subscription, says whose it is without buying again', async () => {
    iap.getAvailablePurchases.mockResolvedValueOnce([purchase]);
    const theirs = { functions: { invoke: vi.fn(async () => ({ data: null, error: { context: { status: 403 } } })) } };
    const onChecking = vi.fn();
    expect(await createStore(theirs as never).buy('user-2', onChecking)).toBe('otherAccount');
    expect(onChecking).toHaveBeenCalled();
    expect(iap.requestPurchase).not.toHaveBeenCalled();

    iap.getAvailablePurchases.mockResolvedValueOnce([purchase]);
    expect(await createStore(client(true) as never).buy('user-1')).toBe('subscribed');
    expect(iap.requestPurchase).not.toHaveBeenCalled();
  });

  it('a held purchase that no longer unlocks anything: buys as usual', async () => {
    iap.getAvailablePurchases.mockResolvedValueOnce([purchase]);
    iap.requestPurchase.mockResolvedValue(purchase);
    const c = { functions: { invoke: vi.fn().mockResolvedValueOnce({ data: { active: false }, error: null }).mockResolvedValue({ data: { active: true }, error: null }) } };
    expect(await createStore(c as never).buy('user-1')).toBe('subscribed');
    expect(iap.requestPurchase).toHaveBeenCalled();
  });

  it('a cancelled sheet says nothing', async () => {
    iap.requestPurchase.mockRejectedValue({ code: 'user-cancelled' });
    expect(await createStore(client(true) as never).buy('user-1')).toBe('cancelled');
  });
});
