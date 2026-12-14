import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { createGroceryTicks, saveTickWith, type GroceryTicks, type PendingTick, type TickStorage } from './grocery-ticks';
import { useSession } from './session';
import type { Client } from './supabase';

const GroceryTicksContext = createContext<GroceryTicks | null>(null);

/**
 * The family's grocery ticks on their way to the database (lib/grocery-ticks.ts), app-wide: a tick
 * keeps saving after the list is left, and ticks left from a previous run are picked up at start.
 */
export function GroceryTicksProvider({ client, storage, children }: { client: Pick<Client, 'from' | 'auth'>; storage?: TickStorage; children: ReactNode }) {
  const queryClient = useQueryClient();
  const { state } = useSession();
  const [ticks] = useState(() =>
    createGroceryTicks({ save: saveTickWith(client), storage, onSettled: () => void queryClient.invalidateQueries({ queryKey: ['grocery_items'] }) }),
  );
  const userId = state.status === 'ready' ? state.userId : null;
  const signedOut = state.status === 'signedOut';
  // Signing out, or someone else signing in, forgets the last person's ticks still waiting, on the
  // device too; then this person's own are picked up.
  const owner = useRef<string | null>(null);
  useEffect(() => {
    if (signedOut || (userId && owner.current && owner.current !== userId)) void ticks.clear();
    if (userId) {
      owner.current = userId;
      void ticks.resume(userId);
    } else if (signedOut) owner.current = null;
  }, [ticks, userId, signedOut]);
  return <GroceryTicksContext.Provider value={ticks}>{children}</GroceryTicksContext.Provider>;
}

export function useGroceryTicks(): { ticks: GroceryTicks; pending: readonly PendingTick[] } {
  const ticks = useContext(GroceryTicksContext);
  if (!ticks) throw new Error('useGroceryTicks needs a GroceryTicksProvider');
  const pending = useSyncExternalStore(ticks.subscribe, ticks.pending, ticks.pending);
  return { ticks, pending };
}
