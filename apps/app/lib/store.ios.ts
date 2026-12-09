import {
  deepLinkToSubscriptions,
  ErrorCode,
  fetchProducts,
  finishTransaction,
  getAvailablePurchases,
  initConnection,
  purchaseErrorListener,
  purchaseUpdatedListener,
  requestPurchase,
  type Purchase,
} from 'expo-iap';
import { PLAN_PRODUCT_ID } from '@cocon/schemas';
import type { RestoreResult, Store } from './store';
import type { Client } from './supabase';

/**
 * Spec 095 FR-008: the subscription, bought with StoreKit 2 (expo-iap) in the iPhone app. The
 * purchase carries the buyer's user id (`appAccountToken`), and the server checks it with Apple
 * (`app-store` /verify) before the transaction is finished. store.ts is the web's.
 */

let connected: Promise<unknown> | null = null;
const connect = () => (connected ??= initConnection().catch((e: unknown) => ((connected = null), Promise.reject(e))));

/** The signed transaction (JWS) StoreKit gave for this purchase. */
const jwsOf = (purchase: Purchase) => purchase.purchaseToken ?? null;

/** After Apple's sheet closed with no purchase in its answer: how long a late purchase event may take. */
const LATE_EVENT_MS = 5_000;
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Past this, the check counts as failed ("Tap Restore purchases in a minute"), so nothing waits forever. */
const VERIFY_TIMEOUT_MS = 30_000;

/** `app-store` /verify: 'active' when the subscription is live and saved for the family. */
async function verify(client: Pick<Client, 'functions'>, purchase: Purchase): Promise<'active' | 'inactive' | 'notYours' | 'failed'> {
  const jws = jwsOf(purchase);
  if (!jws) return 'failed';
  const { data, error } = await client.functions.invoke<{ active?: boolean }>('app-store/verify', { body: { transaction: jws }, timeout: VERIFY_TIMEOUT_MS });
  // 403 not_yours: the purchase carries another Cocon account's id (handler.ts).
  if (error) return (error as { context?: { status?: number } }).context?.status === 403 ? 'notYours' : 'failed';
  return data?.active ? 'active' : 'inactive';
}

/** Our subscription as this Apple Account holds it now (StoreKit's current entitlements). */
const ownedPurchases = async () => (await getAvailablePurchases()).filter((p) => p.productId === PLAN_PRODUCT_ID);

/** Each held purchase checked by our server: 'found' when one is live for this person's family. */
async function checkAll(client: Pick<Client, 'functions'>, purchases: Purchase[]): Promise<RestoreResult> {
  let result: RestoreResult = 'none';
  for (const purchase of purchases) {
    const verified = await verify(client, purchase).catch(() => 'failed' as const);
    if (verified === 'active') return 'found';
    if (verified === 'notYours') result = 'otherAccount';
  }
  return result;
}

export function createStore(client: Pick<Client, 'functions'>): Store {
  return {
    available: true,
    price: async () => {
      await connect();
      const products = await fetchProducts({ skus: [PLAN_PRODUCT_ID], type: 'subs' });
      const product = (products ?? []).find((p) => p.id === PLAN_PRODUCT_ID);
      return product?.displayPrice ?? null;
    },
    buy: async (userId, onChecking) => {
      await connect();
      // An Apple Account holds one subscription: when it already has ours, Apple doesn't sell it again
      // and may only answer "cancelled" (seen on TestFlight: Subscribe did nothing). Check what it
      // holds first, and say whose it is, as Restore purchases does.
      const owned = await ownedPurchases().catch(() => []);
      if (owned.length > 0) {
        onChecking?.();
        const result = await checkAll(client, owned);
        if (result === 'found') return 'subscribed';
        if (result === 'otherAccount') return 'otherAccount';
      }
      let stop: () => void = () => undefined;
      const heard = new Promise<Purchase | 'cancelled' | 'failed'>((resolve) => {
        const done = purchaseUpdatedListener((purchase) => {
          if (purchase.productId === PLAN_PRODUCT_ID) resolve(purchase);
        });
        const failed = purchaseErrorListener((error) => resolve(error.code === ErrorCode.UserCancelled ? 'cancelled' : 'failed'));
        stop = () => {
          done.remove();
          failed.remove();
        };
      });
      let purchase: Purchase | 'cancelled' | 'failed' | 'noPurchase';
      try {
        // Resolves once Apple's sheet closes. Its own answer counts too: StoreKit doesn't always send
        // an event (seen on TestFlight: the button then waited forever), so an empty answer gets a
        // few seconds for a late event, then counts as failed.
        const returned = await requestPurchase({ type: 'subs', request: { apple: { sku: PLAN_PRODUCT_ID, appAccountToken: userId } } });
        const own = (Array.isArray(returned) ? returned : returned ? [returned] : []).find((p) => p.productId === PLAN_PRODUCT_ID);
        purchase = own ?? (await Promise.race([heard, wait(LATE_EVENT_MS).then(() => 'noPurchase' as const)]));
      } catch (e) {
        const code = (e as { code?: unknown }).code;
        purchase = code === ErrorCode.UserCancelled ? 'cancelled' : 'failed';
      } finally {
        stop();
      }
      if (purchase === 'cancelled' || purchase === 'failed' || purchase === 'noPurchase') return purchase;
      onChecking?.();
      // Finished only once the server has it: otherwise StoreKit hands it back on the next launch.
      const verified = await verify(client, purchase).catch(() => 'failed' as const);
      if (verified === 'failed') return 'unverified';
      // Not ours to finish: it belongs to the other account's family.
      if (verified === 'notYours') return 'otherAccount';
      await finishTransaction({ purchase, isConsumable: false }).catch(() => undefined);
      return verified === 'active' ? 'subscribed' : 'unverified';
    },
    restore: async (onChecking) => {
      await connect();
      const purchases = await ownedPurchases();
      if (purchases.length > 0) onChecking?.();
      return checkAll(client, purchases);
    },
    manage: async () => {
      await deepLinkToSubscriptions();
    },
  };
}

