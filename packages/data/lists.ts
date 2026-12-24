import { ListBody, ListName, ListPinKey, ListSource, ListType, ListVisibility, NewList } from '@cocon/schemas';
import { z } from 'zod';
import type { Db } from './client';

// Spec 105: lists, read and written the same way by the app and (spec 111) the MCP server. RLS
// decides who sees an "Only me" list; nothing here filters on visibility.

const Instant = z.iso.datetime({ offset: true });

const Stored = z.object({
  id: z.uuid(),
  type: ListType,
  name: z.string(),
  visibility: ListVisibility,
  /** A note (classic lists only; '' otherwise). */
  body: z.string(),
  settings: z.record(z.string(), z.unknown()),
  /** Who last changed the name or the body, ticks included; when. */
  edited_by: z.uuid().nullable(),
  edited_at: Instant,
  /** Spec 106 (NC-9): the last edit was a guest's tick through the shared link. */
  edited_via_link: z.boolean(),
  created_by: z.uuid().nullable(),
  created_at: Instant,
  /** 'app' or the assistant's name. */
  source: z.string(),
  /** Spec 112 FR-011: other families find and follow it, under `public_name` ("Shown as"). */
  public: z.boolean(),
  public_name: z.string().nullable(),
  public_about: z.string().nullable(),
  /** FR-006: the list it follows ("cocon" or "trakt", its id there) and who made that; null for the family's own. */
  follows_source: ListSource.nullable(),
  follows_ref: z.string().nullable(),
  follows_maker: z.string().nullable(),
  synced_at: Instant.nullable(),
  /** The list it followed isn't shared any more: said once, then cleared (`takeFollowEnded`). */
  follow_ended_at: Instant.nullable(),
});
export type StoredList = z.infer<typeof Stored>;

const COLUMNS = 'id, type, name, visibility, body, settings, edited_by, edited_at, edited_via_link, created_by, created_at, source, public, public_name, public_about, follows_source, follows_ref, follows_maker, synced_at, follow_ended_at';

/** The family's lists this member sees, newest first (FR-004's "All lists"). */
export async function loadLists(client: Pick<Db, 'from'>): Promise<StoredList[]> {
  const { data, error } = await client.from('lists').select(COLUMNS).is('deleted_at', null).order('created_at', { ascending: false }).order('id');
  if (error) throw error;
  return z.array(Stored).parse(data);
}

/** One list, or null when it's gone, deleted, or someone else's Only me list. */
export async function loadList(client: Pick<Db, 'from'>, id: string): Promise<StoredList | null> {
  const { data, error } = await client.from('lists').select(COLUMNS).eq('id', z.uuid().parse(id)).is('deleted_at', null).maybeSingle();
  if (error) throw error;
  return data ? Stored.parse(data) : null;
}

// --- Spec 111: what assistants read (never `settings`: payment handles, delivery address) ----------

const Brief = Stored.omit({ settings: true, public: true, public_name: true, public_about: true, follows_source: true, follows_ref: true, follows_maker: true, synced_at: true, follow_ended_at: true });
export type BriefList = z.infer<typeof Brief>;
const BRIEF_COLUMNS = 'id, type, name, visibility, body, edited_by, edited_at, edited_via_link, created_by, created_at, source';

/** The lists the member sees, without their settings, newest first. */
export async function loadBriefLists(client: Pick<Db, 'from'>): Promise<BriefList[]> {
  const { data, error } = await client.from('lists').select(BRIEF_COLUMNS).is('deleted_at', null).order('created_at', { ascending: false }).order('id');
  if (error) throw error;
  return z.array(Brief).parse(data);
}

/** One list without its settings, or null when it's gone, deleted, or someone else's Only me list. */
export async function loadBriefList(client: Pick<Db, 'from'>, id: string): Promise<BriefList | null> {
  const { data, error } = await client.from('lists').select(BRIEF_COLUMNS).eq('id', z.uuid().parse(id)).is('deleted_at', null).maybeSingle();
  if (error) throw error;
  return data ? Brief.parse(data) : null;
}

/** Create list, read back without its settings. */
export async function createBriefList(client: Pick<Db, 'from'>, familyId: string, input: NewList, body = ''): Promise<BriefList> {
  const { type, name, visibility } = NewList.parse(input);
  const { data, error } = await client
    .from('lists')
    .insert({ family_id: z.uuid().parse(familyId), type, name, visibility, body: ListBody.parse(body) })
    .select(BRIEF_COLUMNS)
    .single();
  if (error) throw error;
  return Brief.parse(data);
}

/**
 * Each gift list's date (YYYY-MM-DD or null), whether it takes chip-ins and is in gift list mode
 * (spec 113), by list id: the only settings assistants read.
 */
export async function loadGiftListDates(client: Pick<Db, 'rpc'>): Promise<Map<string, { event_date: string | null; chip_in: boolean; gift_mode: boolean }>> {
  const { data, error } = await client.rpc('gift_list_dates');
  if (error) throw error;
  const rows = z.array(z.object({ list_id: z.uuid(), event_date: z.iso.date().nullable(), chip_in: z.boolean(), gift_mode: z.boolean() })).parse(data);
  return new Map(rows.map((r) => [r.list_id, { event_date: r.event_date, chip_in: r.chip_in, gift_mode: r.gift_mode }]));
}

/** A gift list's date (null clears it): false when it isn't a gift list the member sees. */
export async function setGiftListDate(client: Pick<Db, 'rpc'>, listId: string, date: string | null): Promise<boolean> {
  const { data, error } = await client.rpc('set_gift_list_date', { p_list: z.uuid().parse(listId), p_date: date === null ? null : z.iso.date().parse(date) } as never);
  if (error) throw error;
  return data === true;
}

/** Spec 113: turns a gift list's gift list mode on or off: false when it isn't a gift list the member sees. */
export async function setGiftMode(client: Pick<Db, 'rpc'>, listId: string, on: boolean): Promise<boolean> {
  const { data, error } = await client.rpc('set_gift_mode', { p_list: z.uuid().parse(listId), p_on: z.boolean().parse(on) });
  if (error) throw error;
  return data === true;
}

/** FR-007: Create list. A gift list says from the start whether it's in gift list mode (spec 113). */
export async function createList(client: Pick<Db, 'from'>, familyId: string, input: NewList, body = '', giftMode = false): Promise<StoredList> {
  const { type, name, visibility } = NewList.parse(input);
  const { data, error } = await client
    .from('lists')
    .insert({ family_id: z.uuid().parse(familyId), type, name, visibility, body: ListBody.parse(body), ...(type === 'gift' ? { settings: { gift_mode: giftMode } } : {}) })
    .select(COLUMNS)
    .single();
  if (error) throw error;
  return Stored.parse(data);
}

/** FR-008: List settings' Name and Who sees it. */
export async function updateList(client: Pick<Db, 'from'>, id: string, change: { name?: string; visibility?: ListVisibility }): Promise<void> {
  const patch = {
    ...(change.name === undefined ? {} : { name: ListName.parse(change.name) }),
    ...(change.visibility === undefined ? {} : { visibility: ListVisibility.parse(change.visibility) }),
  };
  const { data, error } = await client.from('lists').update(patch).eq('id', z.uuid().parse(id)).select('id');
  if (error) throw error;
  if (data.length === 0) throw new Error('list_not_found');
}

/**
 * FR-010, FR-013: a tick or an added item. Saves only over the body it was made on (`from`): false
 * when the body moved on meanwhile, so the caller refetches and the member tries again.
 */
export async function setListBody(client: Pick<Db, 'rpc'>, id: string, from: string, to: string): Promise<boolean> {
  const { data, error } = await client.rpc('set_list_body', { p_list: z.uuid().parse(id), p_from: from, p_to: ListBody.parse(to) });
  if (error) throw error;
  return data;
}

/**
 * FR-012: the editor's ✓. Last save wins; returns who edited the list since `seen` (the
 * `edited_at` the editor opened on), when it wasn't this member, for the toast.
 */
export async function saveList(client: Pick<Db, 'rpc'>, id: string, name: string, body: string, seen: string): Promise<string | null> {
  const { data, error } = await client.rpc('save_list', {
    p_list: z.uuid().parse(id),
    p_name: ListName.parse(name),
    p_body: ListBody.parse(body),
    p_seen: Instant.parse(seen),
  });
  if (error) throw error;
  return z.uuid().nullable().parse(data ?? null);
}

/** FR-009: Delete list (soft, 30 days in Recently deleted), or Undo / Restore. */
export async function deleteList(client: Pick<Db, 'from'>, id: string, deleted = true): Promise<void> {
  const { error } = await client
    .from('lists')
    .update({ deleted_at: deleted ? new Date().toISOString() : null })
    .eq('id', z.uuid().parse(id));
  if (error) throw error;
}

const Deleted = z.object({ id: z.uuid(), type: ListType, name: z.string(), deleted_at: Instant, deleted_by: z.uuid().nullable() });
export type DeletedList = z.infer<typeof Deleted>;

/** Lists deleted since `since`, newest first (Recently deleted, spec 018). */
export async function loadDeletedLists(client: Pick<Db, 'from'>, since: string): Promise<DeletedList[]> {
  const { data, error } = await client
    .from('lists')
    .select('id, type, name, deleted_at, deleted_by')
    .not('deleted_at', 'is', null)
    .gt('deleted_at', Instant.parse(since))
    .order('deleted_at', { ascending: false })
    .order('id');
  if (error) throw error;
  return z.array(Deleted).parse(data);
}

/** Removes a deleted list for good, with what's in it (the database only removes deleted ones). */
export async function deleteListNow(client: Pick<Db, 'from'>, id: string): Promise<void> {
  const { data, error } = await client.from('lists').delete().eq('id', z.uuid().parse(id)).not('deleted_at', 'is', null).select('id');
  if (error) throw error;
  if (data.length === 0) throw new Error('list_not_found');
}

// --- Pins and the edit hint (FR-002, FR-013) ---------------------------------------------------

const Pin = z.object({ list_key: z.string(), pinned_at: Instant.nullable() });
export type ListPin = z.infer<typeof Pin>;

/** This member's pins, pinned and unpinned (RLS: only their own rows). */
export async function loadListPins(client: Pick<Db, 'from'>): Promise<ListPin[]> {
  const { data, error } = await client.from('list_pins').select('list_key, pinned_at');
  if (error) throw error;
  return z.array(Pin).parse(data);
}

/** Pin to top / Unpin. Pinning again puts it last among the pinned. */
export async function setListPin(client: Pick<Db, 'from'>, familyId: string, memberId: string, key: string, pinned: boolean): Promise<void> {
  const { error } = await client
    .from('list_pins')
    .upsert({ family_id: z.uuid().parse(familyId), member_id: z.uuid().parse(memberId), list_key: ListPinKey.parse(key), pinned_at: pinned ? new Date().toISOString() : null }, { onConflict: 'member_id,list_key' });
  if (error) throw error;
}

/** Whether this member has edited a list once (the hint then goes, on every device). */
export async function loadListEditHintDone(client: Pick<Db, 'from'>): Promise<boolean> {
  const { data, error } = await client.from('member_list_settings').select('edit_hint_done_at').maybeSingle();
  if (error) throw error;
  return data?.edit_hint_done_at != null;
}

export async function markListEditHintDone(client: Pick<Db, 'from'>, familyId: string, memberId: string): Promise<void> {
  const { error } = await client
    .from('member_list_settings')
    .upsert({ family_id: z.uuid().parse(familyId), member_id: z.uuid().parse(memberId), edit_hint_done_at: new Date().toISOString() }, { onConflict: 'member_id' });
  if (error) throw error;
}
