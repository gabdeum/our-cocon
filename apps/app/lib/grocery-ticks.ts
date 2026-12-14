import { z } from 'zod';
import { onlineManager } from '@tanstack/react-query';
import * as data from '@cocon/data';
import type { GroceryItem } from '@cocon/data';
import type { Client } from './supabase';

/**
 * Grocery ticks that hold on a bad connection (spec 020 FR-005, offline shopping).
 *
 * A tick shows at once and stays, as if you were the only one shopping: it is saved in the
 * background, again and again while the connection is bad or missing, and kept on the device until
 * it is (so closing the app doesn't lose it). Meanwhile no refetch or live change can undo it on
 * screen. It gives way only to someone else's change made after the tap (the row's `updated_at`),
 * or to a refusal (the item is gone, the family is read-only): then the list shows the database.
 */

/** A tick or untick waiting for, or just past, its save. */
export interface PendingTick {
  id: string;
  familyId: string;
  userId: string;
  checked: boolean;
  /** When it was tapped (ISO). */
  at: string;
  /** When the database took it; kept a moment so a refetch already on its way can't undo it. */
  savedAt: number | null;
}

/**
 * `applied`: saved. `superseded`: someone changed the item after the tap, or it's gone. `retry`:
 * no answer (offline, timeout, server down). `failed`: refused.
 */
export type TickResult = 'applied' | 'superseded' | 'retry' | 'failed';
/** Saves one tick for `userId`. `after`: only if nobody changed the item since then (a late save). */
export type SaveTick = (id: string, checked: boolean, after: string | null, userId: string) => Promise<TickResult>;

/** What's kept on the device, checked when read back. */
const StoredTicks = z.array(
  z.object({ id: z.uuid(), familyId: z.uuid(), userId: z.uuid(), checked: z.boolean(), at: z.iso.datetime(), savedAt: z.null() }),
);

export interface TickStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export const STORAGE_KEY = 'cocon-grocery-ticks';
/** How long a saved tick still wins over what's loaded. */
export const SAVED_HOLD_MS = 15_000;
/** A tick never saved in a day is dropped: the shop is long over. */
export const MAX_AGE_MS = 24 * 60 * 60 * 1000;
const BACKOFF_MS = [1_000, 2_000, 4_000, 8_000, 15_000, 30_000];

const retryable = (status: number) => status === 0 || status === 408 || status === 429 || status >= 500;

/** The database write: unconditional when on time, else only if the item is unchanged since the tap. */
export function saveTickWith(client: Pick<Client, 'from' | 'auth'>): SaveTick {
  return async (id, checked, after, userId) => {
    try {
      // With an expired token and no network there's no session: sent without one, RLS would match
      // nothing and the tick would look superseded.
      const { data: auth } = await client.auth.getSession();
      if (!auth.session) return 'retry';
      // Someone else is signed in now: never saved as them.
      if (auth.session.user.id !== userId) return 'superseded';
      const { data: rows, error, status } = after
        ? await data.setCheckedUnlessChanged(client, id, checked, new Date(after), userId)
        : await data.setChecked(client, id, checked).select('id');
      if (error) return retryable(status) ? 'retry' : 'failed';
      return rows.length > 0 ? 'applied' : 'superseded';
    } catch {
      return 'retry';
    }
  };
}

export interface GroceryTicks {
  /** Ticks or unticks an item; resolves once settled ('failed' only when refused). */
  tick(item: Pick<GroceryItem, 'id'>, checked: boolean, who: { familyId: string; userId: string }): Promise<'saved' | 'failed'>;
  /** Everything pending, for the overlay. A new array after every change. */
  pending(): readonly PendingTick[];
  subscribe(listener: () => void): () => void;
  /** The list as loaded: saved ticks it now agrees with are done. */
  settle(items: readonly Pick<GroceryItem, 'id' | 'checked'>[]): void;
  /** Picks up this person's ticks left from a previous run. */
  resume(userId: string): Promise<void>;
  /** Sign-out: forgets everything. */
  clear(): Promise<void>;
}

export function createGroceryTicks({
  save,
  storage,
  onSettled,
  now = () => Date.now(),
  isOnline = () => onlineManager.isOnline(),
  onOnline = (listener: () => void) => onlineManager.subscribe((online) => online && listener()),
}: {
  save: SaveTick;
  storage?: TickStorage;
  /** After a tick settles: refetch the list. */
  onSettled: () => void;
  now?: () => number;
  isOnline?: () => boolean;
  onOnline?: (listener: () => void) => () => void;
}): GroceryTicks {
  const ticks = new Map<string, PendingTick>();
  // Every tap counts; the loop sends the latest one.
  const taps = new Map<string, number>();
  const waiters = new Map<string, ((result: 'saved' | 'failed') => void)[]>();
  const running = new Set<string>();
  const late = new Set<string>();
  const listeners = new Set<() => void>();
  let snapshot: readonly PendingTick[] = [];

  const changed = () => {
    snapshot = [...ticks.values()];
    for (const l of listeners) l();
    if (storage) {
      const unsaved = snapshot.filter((t) => t.savedAt === null);
      void (unsaved.length > 0 ? storage.setItem(STORAGE_KEY, JSON.stringify(unsaved)) : storage.removeItem(STORAGE_KEY)).catch(() => undefined);
    }
  };

  const finish = (id: string, result: 'saved' | 'failed') => {
    for (const resolve of waiters.get(id) ?? []) resolve(result);
    waiters.delete(id);
  };

  // Waits for the backoff, or less if the connection comes back.
  const pause = (attempt: number) =>
    new Promise<void>((resolve) => {
      const ms = isOnline() ? (BACKOFF_MS[Math.min(attempt, BACKOFF_MS.length - 1)] ?? 30_000) : 60_000;
      const done = () => {
        clearTimeout(timer);
        stop();
        resolve();
      };
      const timer = setTimeout(done, ms);
      const stop = onOnline(done);
    });

  const run = async (id: string) => {
    if (running.has(id)) return;
    running.add(id);
    let attempt = 0;
    try {
      for (;;) {
        const t = ticks.get(id);
        if (!t || t.savedAt !== null) return;
        if (now() - Date.parse(t.at) > MAX_AGE_MS) {
          ticks.delete(id);
          changed();
          finish(id, 'saved');
          return;
        }
        const tap = taps.get(id);
        const result = isOnline() ? await save(id, t.checked, attempt > 0 || late.has(id) ? t.at : null, t.userId) : 'retry';
        if (result === 'retry') {
          await pause(attempt++);
          continue;
        }
        // Tapped again while this one was on its way: send the latest.
        if (taps.get(id) !== tap) {
          attempt = 0;
          continue;
        }
        late.delete(id);
        if (result === 'applied') {
          ticks.set(id, { ...t, savedAt: now() });
          changed();
          setTimeout(() => {
            const held = ticks.get(id);
            if (held?.savedAt == null) return;
            ticks.delete(id);
            changed();
            onSettled();
          }, SAVED_HOLD_MS);
          finish(id, 'saved');
        } else {
          ticks.delete(id);
          changed();
          finish(id, result === 'failed' ? 'failed' : 'saved');
        }
        onSettled();
        return;
      }
    } finally {
      running.delete(id);
    }
  };

  return {
    tick(item, checked, who) {
      ticks.set(item.id, { id: item.id, ...who, checked, at: new Date(now()).toISOString(), savedAt: null });
      taps.set(item.id, (taps.get(item.id) ?? 0) + 1);
      changed();
      const settled = new Promise<'saved' | 'failed'>((resolve) => waiters.set(item.id, [...(waiters.get(item.id) ?? []), resolve]));
      void run(item.id);
      return settled;
    },
    pending: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    settle(items) {
      let any = false;
      for (const item of items) {
        const t = ticks.get(item.id);
        if (t?.savedAt != null && t.checked === item.checked) {
          ticks.delete(item.id);
          any = true;
        }
      }
      if (any) changed();
    },
    async resume(userId) {
      if (!storage) return;
      let saved: PendingTick[];
      try {
        const raw = await storage.getItem(STORAGE_KEY);
        const parsed = StoredTicks.safeParse(raw ? JSON.parse(raw) : []);
        saved = parsed.success ? parsed.data : [];
      } catch {
        return;
      }
      const mine = saved.filter((t) => t.userId === userId && !ticks.has(t.id) && now() - Date.parse(t.at) <= MAX_AGE_MS);
      if (mine.length === 0) return;
      for (const t of mine) {
        ticks.set(t.id, { ...t, savedAt: null });
        // Tapped before the app closed: saved only if nobody changed the item since.
        late.add(t.id);
      }
      changed();
      for (const t of mine) void run(t.id);
    },
    async clear() {
      ticks.clear();
      late.clear();
      for (const id of [...waiters.keys()]) finish(id, 'saved');
      changed();
      await storage?.removeItem(STORAGE_KEY).catch(() => undefined);
    },
  };
}

/**
 * The list as it shows: each pending tick over what was loaded. A tick the loaded list already
 * agrees with leaves the item as it is (who ticked it, when).
 */
export function withTicks<T extends Pick<GroceryItem, 'id' | 'checked' | 'checked_by' | 'checked_at'>>(items: readonly T[], ticks: readonly PendingTick[], familyId: string): T[] {
  const byId = new Map(ticks.filter((t) => t.familyId === familyId).map((t) => [t.id, t]));
  if (byId.size === 0) return items as T[];
  return items.map((item) => {
    const t = byId.get(item.id);
    if (!t || t.checked === item.checked) return item;
    return { ...item, checked: t.checked, checked_by: t.checked ? t.userId : null, checked_at: t.checked ? t.at : null };
  });
}
