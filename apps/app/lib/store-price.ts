import { useEffect, useState } from 'react';
import { createStore } from './store';
import type { Client } from './supabase';

/**
 * The subscription's price as the App Store sells it here ("$2.99", "2,49 €"), on the iPhone; null on
 * the web, while it loads, or when it can't be read: callers then show `PLAN_PRICE_USD`. Apple's price
 * is the one charged (App Store Connect), so the iPhone app follows it without an update.
 */
export function useStorePrice(client: Pick<Client, 'functions'> | undefined): string | null {
  const [price, setPrice] = useState<string | null>(null);
  useEffect(() => {
    if (!client) return;
    const store = createStore(client);
    if (!store.available) return;
    let live = true;
    store
      .price()
      .then((p) => live && setPrice(p))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [client]);
  return price;
}
