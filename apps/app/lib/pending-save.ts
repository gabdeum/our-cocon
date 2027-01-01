import AsyncStorage from '@react-native-async-storage/async-storage';
import { z } from 'zod';
import { ShareToken } from '@cocon/schemas';

/**
 * "Save to my Our Cocon" while signed out or without a family (spec 019 FR-004): the link waits
 * on this device through sign-in and family setup, then the shared page saves it. It waits an hour
 * at most, and signing out clears it, so it never lands in the next person's family.
 */
const KEY = 'cocon.pendingSave';
export const PENDING_SAVE_MS = 60 * 60 * 1000;

export type PendingStorage = Pick<typeof AsyncStorage, 'getItem' | 'setItem' | 'removeItem'>;

/** The link: a recipe's own token, or (spec 114) a shared recipe list's and the recipe in it, or (spec 120) a whole shared list. */
const PendingSave = z.object({ token: ShareToken, recipe: z.uuid().optional(), list: z.literal(true).optional() });
export type PendingSave = z.infer<typeof PendingSave>;

/** The page that saves it: `/r/<token>`, `/l/<token>/recipes/<id>`, or `/l/<token>`. */
export const pendingSavePath = (link: PendingSave) => (link.list ? `/l/${link.token}` : link.recipe === undefined ? `/r/${link.token}` : `/l/${link.token}/recipes/${link.recipe}`);

export async function rememberPendingSave(link: PendingSave, storage: PendingStorage = AsyncStorage, now = Date.now()): Promise<void> {
  await storage.setItem(KEY, JSON.stringify({ ...link, at: now })).catch(() => undefined);
}

/** The waiting link, or null when there's none or it waited too long. */
export async function pendingSave(storage: PendingStorage = AsyncStorage, now = Date.now()): Promise<PendingSave | null> {
  const raw = await storage.getItem(KEY).catch(() => null);
  try {
    const { at, ...link } = JSON.parse(raw ?? 'null') as { at?: unknown };
    if (typeof at !== 'number' || now - at > PENDING_SAVE_MS || at > now) return null;
    return PendingSave.safeParse(link).data ?? null;
  } catch {
    return null;
  }
}

export async function clearPendingSave(storage: PendingStorage = AsyncStorage): Promise<void> {
  await storage.removeItem(KEY).catch(() => undefined);
}
