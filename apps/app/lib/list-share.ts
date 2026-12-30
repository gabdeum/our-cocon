import { CHECKLIST_LINE, type LinkAccess, type ShareDuration } from '@cocon/schemas';
import { strings } from '../strings';
import { expiresAtFor, type GroceryShareLink } from './grocery-share';
import { appUrl } from './links';
import { shareMessage, systemShare, type ShareDeps, type ShareOutcome } from './system-share';
import type { ShareLink, ShareOptions } from '../components/shared/use-share-link';
import type { Client } from './supabase';

// Spec 106: a family list shared by link, `/l/<token>`, through the spec 072 sheet. The database
// makes and checks every link (supabase/migrations/20261216120000_list_share_links.sql).

/** The list's link (FR-001, NC-11): `/l/<token>` on the app's host, like the grocery link. */
export function listShareUrl(token: string) {
  return appUrl(`/l/${token}`);
}

/** The sheet's query key. Under the table's name, like every family query. */
export const listShareKey = (listId: string) => ['list_share_links', listId] as const;

const columns = 'id, token, duration, expires_at, access, created_at';

/**
 * The list's live link, or null (none, stopped, or its time is up: a new one replaces it), with
 * who opened it (FR-003): how many guests, and the names they gave (spec 108).
 */
export async function loadListShare(client: Pick<Client, 'from'>, listId: string, now: Date = new Date()): Promise<ShareLink | null> {
  const { data, error } = await client.from('list_share_links').select(columns).eq('list_id', listId).is('trip_id', null).is('stopped_at', null).maybeSingle();
  if (error) throw error;
  if (!data || (data.expires_at && Date.parse(data.expires_at) <= now.getTime())) return null;
  const guests = await client.from('list_share_guests').select('name').eq('link_id', data.id).order('created_at');
  if (guests.error) throw guests.error;
  const { token, duration, expires_at, access, created_at } = data;
  return {
    ...({ token, duration, expires_at, access, created_at } as ShareLink),
    opened: { count: guests.data.length, names: guests.data.flatMap((g) => (g.name ? [g.name] : [])) },
  };
}

/**
 * "Create link": the list's live link, or a new one with this time and access. `created` says this
 * call made it, for `list_share_created`; two members creating at once get one link (SC-004).
 */
export async function createListShare(
  client: Pick<Client, 'rpc'>,
  listId: string,
  duration: ShareDuration,
  access: LinkAccess,
  now: Date = new Date(),
): Promise<ShareLink & { created: boolean }> {
  const { data, error } = await client.rpc('share_list', {
    p_list: listId,
    p_duration: duration,
    // A null end is "Until I stop" (the types don't know an argument can be null).
    p_expires_at: (expiresAtFor(duration, now)?.toISOString() ?? null) as string,
    p_access: access,
  });
  if (error) throw error;
  const row = data[0];
  if (!row) throw new Error('No share link');
  const { can_edit: _old, ...link } = row;
  return { ...(link as ShareLink & { created: boolean }), opened: { count: 0, names: [] } };
}

/** A pill, a choice or the switch on a live link: applies at once. A new time counts from now. */
export async function setListShareOptions(
  client: Pick<Client, 'from'>,
  token: string,
  options: ShareOptions,
  now: Date = new Date(),
): Promise<Pick<GroceryShareLink, 'expires_at'> | null> {
  const change = options.duration ? { ...options, expires_at: expiresAtFor(options.duration, now)?.toISOString() ?? null } : options;
  const { error } = await client.from('list_share_links').update(change).eq('token', token).is('stopped_at', null);
  if (error) throw error;
  return 'expires_at' in change ? { expires_at: change.expires_at ?? null } : null;
}

/** Stops the link for everyone at once, also once the family is read-only. The database stamps when and who. */
export async function stopListShare(client: Pick<Client, 'rpc'>, token: string): Promise<void> {
  const { error } = await client.rpc('stop_list_share', { p_token: token });
  if (error) throw error;
}

/**
 * The ids of the lists with a live link, for the Lists screen's "Shared" chip. An array, not a Set:
 * the query cache is saved on the device as JSON, where a Set comes back as `{}`.
 */
export async function loadSharedListIds(client: Pick<Client, 'from'>, now: Date = new Date()): Promise<string[]> {
  const { data, error } = await client.from('list_share_links').select('list_id, expires_at').is('stopped_at', null);
  if (error) throw error;
  return [...new Set(data.filter((l) => !l.expires_at || Date.parse(l.expires_at) > now.getTime()).map((l) => l.list_id))];
}

/** The Lists screen's query of shared lists. Under the table's name. */
export const sharedListIdsKey = (familyId: string) => ['list_share_links', familyId, 'ids'] as const;

/** Message, Email and More: the system share sheet with "{name} — {link}". */
export function shareListLink(name: string, token: string, deps: ShareDeps = systemShare): Promise<ShareOutcome> {
  return shareMessage(strings.listShare.shareText(name, listShareUrl(token)), deps);
}

/**
 * FR-008: a classic list as plain text, its name first, checkboxes as "☐" and "☑". Null when the
 * list has nothing in it.
 */
export function classicListText(name: string, body: string): string | null {
  if (!body.trim()) return null;
  const lines = body.split(/\r?\n/).map((line) => {
    const m = CHECKLIST_LINE.exec(line);
    if (!m) return line;
    const indent = /^\s*/.exec(line)?.[0] ?? '';
    return `${indent}${m[2] === ' ' ? '☐' : '☑'} ${m[3] ?? ''}`.trimEnd();
  });
  return `${name}\n\n${lines.join('\n').trim()}`;
}

/** "opened by Mamie Claire and 3 others", "opened by 2 people", "Not opened yet" (FR-003). */
export function openedText(opened: { count: number; names: readonly string[] }): string {
  return strings.listShare.opened(opened.count, opened.names);
}
