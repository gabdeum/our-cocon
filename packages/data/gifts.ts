import { GiftInput, GiftSettingsPatch } from '@cocon/schemas';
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
  position: z.number().int(),
  created_by: z.uuid().nullable(),
  created_at: Instant,
  updated_at: Instant,
  /** 'app' or the assistant's name. */
  source: z.string(),
});
export type StoredGift = z.infer<typeof Stored>;

const COLUMNS = 'id, list_id, name, price_cents, currency, shop_url, shop_name, photo_path, note, most_wanted, chip_in, position, created_by, created_at, updated_at, source';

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

/** FR-002, FR-007: one of a gift list's settings, merged into the others. */
export async function setGiftListSettings(client: Pick<Db, 'rpc'>, listId: string, patch: GiftSettingsPatch): Promise<void> {
  const { data, error } = await client.rpc('set_list_settings', { p_list: z.uuid().parse(listId), p_patch: GiftSettingsPatch.parse(patch) });
  if (error) throw error;
  if (!data) throw new Error('list_not_found');
}
