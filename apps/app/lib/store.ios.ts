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
import type { Store } from './store';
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

/** `app-store` /verify: 'active' when the subscription is live and saved for the family. */
async function verify(client: Pick<Client, 'functions'>, purchase: Purchase): Promise<'active' | 'inactive' | 'failed'> {
  const jws = jwsOf(purchase);
  if (!jws) return 'failed';
  const { data, error } = await client.functions.invoke<{ active?: boolean }>('app-store/verify', { body: { transaction: jws } });
  if (error) return 'failed';
  return data?.active ? 'active' : 'inactive';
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
    buy: async (userId) => {
      await connect();
      const bought = new Promise<Purchase | 'cancelled' | 'failed'>((resolve) => {
        const done = purchaseUpdatedListener((purchase) => {
          if (purchase.productId !== PLAN_PRODUCT_ID) return;
          stop();
          resolve(purchase);
        });
        const failed = purchaseErrorListener((error) => {
          stop();
          resolve(error.code === ErrorCode.UserCancelled ? 'cancelled' : 'failed');
        });
        const stop = () => {
          done.remove();
          failed.remove();
        };
      });
      try {
        await requestPurchase({ type: 'subs', request: { apple: { sku: PLAN_PRODUCT_ID, appAccountToken: userId } } });
      } catch (e) {
        const code = (e as { code?: unknown }).code;
        return code === ErrorCode.UserCancelled ? 'cancelled' : 'failed';
      }
      const purchase = await bought;
      if (purchase === 'cancelled' || purchase === 'failed') return purchase;
      // Finished only once the server has it: otherwise StoreKit hands it back on the next launch.
      const verified = await verify(client, purchase).catch(() => 'failed' as const);
      if (verified === 'failed') return 'unverified';
      await finishTransaction({ purchase, isConsumable: false }).catch(() => undefined);
      return verified === 'active' ? 'subscribed' : 'unverified';
    },
    restore: async () => {
      await connect();
      const purchases = (await getAvailablePurchases()).filter((p) => p.productId === PLAN_PRODUCT_ID);
      let found = false;
      for (const purchase of purchases) {
        if ((await verify(client, purchase).catch(() => 'failed')) === 'active') found = true;
      }
      return found;
    },
    manage: async () => {
      await deepLinkToSubscriptions();
    },
  };
}

