import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { useQueryClient, type Query, type QueryClient, type QueryKey } from '@tanstack/react-query';
import { ChangeEvent, familyChannel } from '@cocon/schemas';
import type { Client } from './supabase';
import type { Member } from './session';

type Listener = (change: ChangeEvent) => void;
export type SyncClient = Pick<Client, 'channel' | 'removeChannel' | 'realtime'>;

const SyncContext = createContext<Set<Listener> | null>(null);

/** Calendar screens keep one query per range under `['events', …]`: a change to who an event is for or its exceptions refetches them too (spec 035). */
const alsoRefetches: Partial<Record<ChangeEvent['table'], string>> = {
  event_members: 'events',
  event_exceptions: 'events',
  // Spec 108: a gift's claims and chip-ins are read with the gifts.
  gift_claims: 'gifts',
  gift_chip_ins: 'gifts',
  // Spec 109: a title's watches are read with the list's titles.
  title_watches: 'list_titles',
};

const loadingMore = (q: Query) => q.state.fetchStatus === 'fetching' && (q.state.fetchMeta as { fetchMore?: unknown } | null)?.fetchMore !== undefined;

/**
 * Refetches the queries under `queryKey`, but never cancels a list loading its next page ("Show
 * more", spec 053 FR-020): that one refetches once its page is in, so the page isn't lost.
 */
export function refetchLive(queryClient: QueryClient, queryKey?: QueryKey): Promise<void> {
  const busy = queryClient.getQueryCache().findAll({ queryKey, predicate: loadingMore });
  const done = queryClient.invalidateQueries({ queryKey, predicate: (q) => !busy.includes(q) });
  for (const q of busy) {
    const stop = queryClient.getQueryCache().subscribe((e) => {
      if (e.query !== q || e.query.state.fetchStatus !== 'idle') return;
      stop();
      void queryClient.invalidateQueries({ queryKey: q.queryKey, exact: true });
    });
  }
  return done;
}

/**
 * Live changes for the signed-in family (spec 004 US1). Listens on the family's private channel;
 * each change refetches that table's queries (keys start with the table name, lib/query.ts), so
 * every open screen updates without a refresh. After a reconnect everything is refetched, since
 * changes made meanwhile were not received.
 */
export function SyncProvider({ client, familyId, children }: { client: SyncClient; familyId: string | null; children: ReactNode }) {
  const queryClient = useQueryClient();
  const [listeners] = useState(() => new Set<Listener>());

  useEffect(() => {
    if (!familyId) return;
    let joinedBefore = false;
    let stopped = false;
    const channel = client.channel(familyChannel(familyId), { config: { private: true } });
    channel.on('broadcast', { event: 'change' }, ({ payload }) => {
      const change = ChangeEvent.safeParse(payload);
      if (!change.success) return;
      void refetchLive(queryClient, [change.data.table]);
      const parent = alsoRefetches[change.data.table];
      if (parent) void refetchLive(queryClient, [parent]);
      for (const listener of listeners) listener(change.data);
    });
    // Private channels check the member's token (realtime.messages policy).
    void client.realtime.setAuth().then(() => {
      if (stopped) return;
      channel.subscribe((status) => {
        if (status !== 'SUBSCRIBED') return;
        if (joinedBefore) void refetchLive(queryClient);
        joinedBefore = true;
      });
    });
    return () => {
      stopped = true;
      void client.removeChannel(channel);
    };
  }, [client, familyId, queryClient, listeners]);

  return <SyncContext.Provider value={listeners}>{children}</SyncContext.Provider>;
}

/** Calls `listener` for every live change in the family, while mounted. */
export function useChanges(listener: Listener): void {
  const listeners = useContext(SyncContext);
  if (!listeners) throw new Error('useChanges needs a SyncProvider');
  useEffect(() => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, [listeners, listener]);
}

/**
 * Who else just changed this recipe, for "Alex just changed this recipe" with Reload (spec 004
 * edge case: the last save wins, and the other person is told). My own saves are ignored.
 * Recipe screens (008, 014) show it with RecipeChangedBanner.
 */
export function useRecipeChangedBy(recipeId: string | null, me: string, members: readonly Member[]): { by: Member | null; dismiss: () => void } {
  const [byId, setById] = useState<string | null>(null);
  useChanges(
    useCallback(
      (change: ChangeEvent) => {
        if (change.table === 'recipes' && change.op !== 'insert' && change.id === recipeId && change.by && change.by !== me) setById(change.by);
      },
      [recipeId, me],
    ),
  );
  const dismiss = useCallback(() => setById(null), []);
  return { by: members.find((m) => m.user_id === byId) ?? null, dismiss };
}
