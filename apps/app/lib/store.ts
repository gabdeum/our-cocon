import type { Client } from './supabase';

/**
 * Spec 095 FR-008: the subscription, bought with StoreKit 2 in the iPhone app (store.ios.ts). The web
 * (and the tests) have nothing to buy: the paywall points to the iPhone app instead (FR-011, FR-012).
 */

export type BuyResult = 'subscribed' | 'cancelled' | 'failed' | 'unverified';

export interface Store {
  /** False on the web: the paywall points to the iPhone app instead. */
  available: boolean;
  /** The localized price, "$2.99" or "3,49 €", from the App Store; null until it answers. */
  price(): Promise<string | null>;
  /**
   * `onChecking` runs once Apple's sheet has closed with a purchase, while our server checks it: the
   * paywall's waiting screen goes up only then, since a screen over Apple's sheet keeps it from showing.
   */
  buy(userId: string, onChecking?: () => void): Promise<BuyResult>;
  /** Restore purchases: true when a live subscription was found and saved. `onChecking` as for `buy`. */
  restore(onChecking?: () => void): Promise<boolean>;
  /** Apple's subscription page (Manage subscription). */
  manage(): Promise<void>;
}

export function createStore(_client: Pick<Client, 'functions'>): Store {
  return {
    available: false,
    price: async () => null,
    buy: async () => 'failed',
    restore: async () => false,
    manage: async () => undefined,
  };
}
