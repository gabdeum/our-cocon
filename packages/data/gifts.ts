import { GiftInput, GiftSettingsPatch, GiftTags } from '@cocon/schemas';
import { z } from 'zod';
import type { Db } from './client';

// Spec 107: a gift list's gifts and settings, read and written the same way by the app and (spec
// 111) the MCP server. RLS decides who sees an Only me list's gifts; nothing here filters on it.

const Instant = z.iso.datetime({ offset: true });

const Stored = z.object({
  id: z.uuid(),
  list_id: z.uuid(),
  name: z.string(),
  price_cents: z.number().int().nullable(),
  currency: z.string().nullable(),
  shop_url: z.string().nullable(),
  shop_name: z.string().nullable(),
  photo_path: z.string().nullable(),
  note: z.string(),
  most_wanted: z.boolean(),
  chip_in: z.boolean(),
  /** Spec 113 (`GiftTags`). */
  tags: z.array(z.string()),
  position: z.number().int(),
  created_by: z.uuid().nullable(),
  created_at: Instant,
  updated_at: Instant,
  /** 'app' or the assistant's name. */
  source: z.string(),
});
export type StoredGift = z.infer<typeof Stored>;

const COLUMNS = 'id, list_id, name, price_cents, currency, shop_url, shop_name, photo_path, note, most_wanted, chip_in, tags, position, created_by, created_at, updated_at, source';

/** A list's gifts, in the order they were added (most wanted first is the page's choice). */
export async function loadGifts(client: Pick<Db, 'from'>, listId: string): Promise<StoredGift[]> {
  const { data, error } = await client.from('gifts').select(COLUMNS).eq('list_id', z.uuid().parse(listId)).is('deleted_at', null).order('position').order('id');
  if (error) throw error;
  return z.array(Stored).parse(data);
}

const Name = z.object({ list_id: z.uuid(), name: z.string() });

/** Every gift's name, by list: the Lists tab's detail ("8 ideas") and its search (spec 105 FR-005). */
export async function loadGiftNames(client: Pick<Db, 'from'>): Promise<z.infer<typeof Name>[]> {
  const { data, error } = await client.from('gifts').select('list_id, name').is('deleted_at', null).order('position').order('id');
  if (error) throw error;
  return z.array(Name).parse(data);
}

/** FR-004: Save a new gift. */
export async function createGift(client: Pick<Db, 'from'>, familyId: string, listId: string, input: GiftInput): Promise<StoredGift> {
  const gift = GiftInput.parse(input);
  const { data, error } = await client
    .from('gifts')
    .insert({ family_id: z.uuid().parse(familyId), list_id: z.uuid().parse(listId), ...gift })
    .select(COLUMNS)
    .single();
  if (error) throw error;
  return Stored.parse(data);
}

/** Edit a gift: every field the form shows (last save wins). */
export async function updateGift(client: Pick<Db, 'from'>, id: string, input: GiftInput): Promise<StoredGift> {
  const { data, error } = await client.from('gifts').update(GiftInput.parse(input)).eq('id', z.uuid().parse(id)).is('deleted_at', null).select(COLUMNS).maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('gift_not_found');
  return Stored.parse(data);
}

/** Spec 111: change some of a gift's fields (never its photo), as an assistant does. */
export async function patchGift(client: Pick<Db, 'from'>, id: string, patch: Partial<Omit<GiftInput, 'photo_path'>>): Promise<StoredGift> {
  const change = GiftInput.omit({ photo_path: true }).partial().parse(patch);
  const { data, error } = await client.from('gifts').update(change).eq('id', z.uuid().parse(id)).is('deleted_at', null).select(COLUMNS).maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('gift_not_found');
  return Stored.parse(data);
}

/** One gift, or null when it's gone, removed, or on someone else's Only me list. */
export async function loadGift(client: Pick<Db, 'from'>, id: string): Promise<StoredGift | null> {
  const { data, error } = await client.from('gifts').select(COLUMNS).eq('id', z.uuid().parse(id)).is('deleted_at', null).maybeSingle();
  if (error) throw error;
  return data ? Stored.parse(data) : null;
}

/** Delete a gift (soft: Undo brings it back; the nightly purge removes it after a day), or Undo. */
export async function deleteGift(client: Pick<Db, 'from'>, id: string, deleted = true): Promise<void> {
  const { data, error } = await client
    .from('gifts')
    .update({ deleted_at: deleted ? new Date().toISOString() : null })
    .eq('id', z.uuid().parse(id))
    .select('id');
  if (error) throw error;
  if (data.length === 0) throw new Error('gift_not_found');
}

/** Spec 113: replaces the tags of one of a list's items, false when it isn't on that list (any more). */
export async function setGiftTags(client: Pick<Db, 'from'>, listId: string, id: string, tags: readonly string[]): Promise<boolean> {
  const { data, error } = await client
    .from('gifts')
    .update({ tags: GiftTags.parse(tags) })
    .eq('id', z.uuid().parse(id))
    .eq('list_id', z.uuid().parse(listId))
    .is('deleted_at', null)
    .select('id');
  if (error) throw error;
  return data.length > 0;
}

/** FR-002, FR-007: one of a gift list's settings, merged into the others. */
export async function setGiftListSettings(client: Pick<Db, 'rpc'>, listId: string, patch: GiftSettingsPatch): Promise<void> {
  const { data, error } = await client.rpc('set_list_settings', { p_list: z.uuid().parse(listId), p_patch: GiftSettingsPatch.parse(patch) });
  if (error) throw error;
  if (!data) throw new Error('list_not_found');
}

// --- Spec 108: what guests did (FR-009, FR-010) ---------------------------------------------------

/**
 * A guest's claim on a gift, as members see it: who, their contact, tracking and message are null
 * while Surprise mode hides them (`revealed` false) or when the guest gave none.
 */
const Claim = z.object({
  id: z.uuid(),
  list_id: z.uuid(),
  gift_id: z.uuid(),
  status: z.enum(['held', 'ordered']),
  held_until: Instant.nullable(),
  guest_name: z.string().nullable(),
  guest_contact: z.string().nullable(),
  tracking: z.string().nullable(),
  message: z.string().nullable(),
  revealed: z.boolean(),
  created_at: Instant,
});
export type StoredGiftClaim = z.infer<typeof Claim>;

const ChipIn = z.object({
  id: z.uuid(),
  list_id: z.uuid(),
  gift_id: z.uuid(),
  amount_cents: z.number().int(),
  currency: z.string(),
  way_app: z.string(),
  guest_name: z.string().nullable(),
  guest_contact: z.string().nullable(),
  message: z.string().nullable(),
  revealed: z.boolean(),
  created_at: Instant,
});
export type StoredGiftChipIn = z.infer<typeof ChipIn>;

export interface GiftActivity {
  claims: StoredGiftClaim[];
  chipIns: StoredGiftChipIn[];
}

/** A list's active claims and its chip-ins, through the views that keep the surprise (SC-003). */
export async function loadGiftActivity(client: Pick<Db, 'from'>, listId: string): Promise<GiftActivity> {
  const id = z.uuid().parse(listId);
  const [claims, chipIns] = await Promise.all([
    client.from('gift_claims_visible').select('id, list_id, gift_id, status, held_until, guest_name, guest_contact, tracking, message, revealed, created_at').eq('list_id', id),
    client.from('gift_chip_ins_visible').select('id, list_id, gift_id, amount_cents, currency, way_app, guest_name, guest_contact, message, revealed, created_at').eq('list_id', id).order('created_at'),
  ]);
  if (claims.error) throw claims.error;
  if (chipIns.error) throw chipIns.error;
  return { claims: z.array(Claim).parse(claims.data), chipIns: z.array(ChipIn).parse(chipIns.data) };
}

/**
 * Spec 111 FR-005: each gift's status as an assistant reads it, never who: taken, and what guests
 * chipped in so far. Gifts nobody touched aren't in the map.
 */
export async function loadGiftStatuses(client: Pick<Db, 'rpc'>, listId: string): Promise<Map<string, { taken: boolean; raised_cents: number }>> {
  const { data, error } = await client.rpc('gift_statuses', { p_list: z.uuid().parse(listId) });
  if (error) throw error;
  const rows = z.array(z.object({ gift_id: z.uuid(), taken: z.boolean(), raised_cents: z.number().int() })).parse(data);
  return new Map(rows.map((r) => [r.gift_id, { taken: r.taken, raised_cents: r.raised_cents }]));
}

/** FR-010 "Free this gift": false when nobody had it any more. */
export async function freeGiftClaim(client: Pick<Db, 'rpc'>, claimId: string): Promise<boolean> {
  const { data, error } = await client.rpc('free_gift_claim', { p_claim: z.uuid().parse(claimId) });
  if (error) throw error;
  return data === true;
}

/** FR-010 "Remove this part": false when it was already gone. */
export async function removeGiftChipIn(client: Pick<Db, 'rpc'>, chipInId: string): Promise<boolean> {
  const { data, error } = await client.rpc('remove_gift_chip_in', { p_id: z.uuid().parse(chipInId) });
  if (error) throw error;
  return data === true;
}
