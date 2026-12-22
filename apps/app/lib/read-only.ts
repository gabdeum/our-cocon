import { READ_ONLY_HINT } from '@cocon/schemas';

/**
 * Spec 095 FR-014: any write refused because the family's free period ended opens the paywall,
 * instead of the screen's usual "couldn't save" toast. Every screen writes through the one Supabase
 * client, so its `fetch` spots the database's refusal (403, hint `read_only`) once, for all of them;
 * `PaywallGate` listens, and `useToast` stays quiet about the failure just after.
 */

type Listener = () => void;
const listeners = new Set<Listener>();
let refusedAt = Number.NEGATIVE_INFINITY;

/** How long after a refusal the screen's own failure toast is dropped. */
export const QUIET_MS = 2000;

/** Calls `listener` on each refused write; returns how to stop. */
export function onReadOnly(listener: Listener): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function noteReadOnly(now = Date.now()): void {
  refusedAt = now;
  for (const listener of listeners) listener();
}

/** A write was just refused: its failure toast would be the wrong message. */
export const readOnlyRecently = (now = Date.now()) => now - refusedAt < QUIET_MS;

/** The client's fetch, watching database answers for the refusal. Never changes the answer. */
export function watchReadOnly(base: typeof fetch): typeof fetch {
  return async (input, init) => {
    const response = await base(input, init);
    if (response.status === 403) {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      // Following a list writes through its function, which passes the refusal on (spec 112).
      if (url.includes('/rest/v1/') || url.includes('/functions/v1/list-sources')) {
        const body = (await response.clone().json().catch(() => null)) as { hint?: unknown } | null;
        if (body?.hint === READ_ONLY_HINT) noteReadOnly();
      }
    }
    return response;
  };
}
