// Generated from packages/schemas by `node scripts/function-schemas.mjs` (spec 090). Do not edit by hand.
import { z } from 'npm:zod@4.6.7';
import { GiftInput } from './gifts.ts';
import { ListBody } from './lists.ts';

// Spec 117: people with the link edit a Notes list or a plain wish list. Shared by the app, the public
// page and the shared-list endpoint, which checks every write with it (FR-006).

/** What people with a list's link can do (FR-002). `tick`: tick boxes, or say "I'm getting this" on a gift list. */
export const LinkAccess = z.enum(['look', 'tick', 'edit']);
export type LinkAccess = z.infer<typeof LinkAccess>;

/** One line for the checklist. */
export const LINE_MAX = 500;

/** What a guest fills in of an item (FR-004): never its photo, Most wanted or the shop's name. */
export const GuestItem = GiftInput.pick({ name: true, price_cents: true, currency: true, shop_url: true, note: true, tags: true });
export type GuestItem = z.infer<typeof GuestItem>;

/** A guest's change (FR-003, FR-004), as the page sends it. `version` is the text they started from. */
export const SharedListEdit = z.discriminatedUnion('op', [
  z.strictObject({ op: z.literal('add_line'), line: z.string().trim().min(1).max(LINE_MAX) }),
  z.strictObject({ op: z.literal('save'), body: ListBody, version: z.string().regex(/^[0-9a-f]{32}$/) }),
  z.strictObject({ op: z.literal('item_add'), item: GuestItem }),
  z.strictObject({ op: z.literal('item_edit'), gift: z.uuid(), item: GuestItem }),
  z.strictObject({ op: z.literal('item_delete'), gift: z.uuid() }),
  z.strictObject({ op: z.literal('item_restore'), gift: z.uuid() }),
]);
export type SharedListEdit = z.infer<typeof SharedListEdit>;

/** A request to the endpoint holds at most this much; a note's text more (FR-006). */
export const SHARED_WRITE_BYTES = 4 * 1024;
export const SHARED_SAVE_BYTES = 64 * 1024;
