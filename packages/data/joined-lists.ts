import { LinkAccess, ListType, ShareToken } from '@cocon/schemas';
import { z } from 'zod';
import type { Db } from './client';

// Spec 120: lists other cocons share, added to this one. A joined list is read live through its link (the
// `shared-list` endpoint), so what the link allows follows at once; only the database's functions touch it.

const Joined = z.object({
  id: z.uuid(),
  token: ShareToken,
  /** The whole family is one guest on the list: a gift one member holds is the others' too. */
  guest: z.uuid(),
  type: ListType,
  name: z.string(),
  /** First names, or what a public list is shown as. */
  shared_by: z.array(z.string()),
  access: LinkAccess,
  /** How many recipes, titles or items; null for notes. */
  items: z.int().min(0).nullable(),
  /** Which of our own recipes are in it. */
  ours: z.array(z.uuid()),
  created_at: z.string(),
});
export type JoinedList = z.infer<typeof Joined>;

/** The family's joined lists whose link still works, last joined first. */
export async function loadJoinedLists(client: Pick<Db, 'rpc'>): Promise<JoinedList[]> {
  const { data, error } = await client.rpc('joined_lists');
  if (error) throw error;
  return z.array(Joined).parse((data as { type: string }[]).filter((r) => ListType.safeParse(r.type).success));
}

/** Adds the list behind a link to the family; `own` when it's the family's own list. `guest`: this browser's id, so what it did there stays its own. */
export async function joinSharedList(client: Pick<Db, 'rpc'>, token: string, guest: string | null): Promise<{ status: 'joined' | 'own'; id: string }> {
  const { data, error } = await client.rpc('join_shared_list', { p_token: ShareToken.parse(token), ...(guest ? { p_guest: z.uuid().parse(guest) } : {}) });
  if (error) throw error;
  return z.object({ status: z.enum(['joined', 'own']), id: z.uuid() }).parse(data);
}

/** Takes it out of the family's lists. The list and the recipes put in it stay with its maker. */
export async function leaveJoinedList(client: Pick<Db, 'rpc'>, id: string): Promise<void> {
  const { error } = await client.rpc('leave_joined_list', { p_id: z.uuid().parse(id) });
  if (error) throw error;
}

/** Puts recipes of ours in a joined list; they stay ours. How many were added, or null when the list is full. */
export async function lendRecipes(client: Pick<Db, 'rpc'>, joined: string, recipes: readonly string[]): Promise<number | null> {
  const { data, error } = await client.rpc('lend_recipes', { p_joined: z.uuid().parse(joined), p_recipes: z.array(z.uuid()).parse([...recipes]) });
  if (error) throw error;
  const answer = z.object({ status: z.enum(['ok', 'full']), added: z.int().optional() }).parse(data);
  return answer.status === 'full' ? null : (answer.added ?? 0);
}

/** Takes one of ours out again. Already out is as good. */
export async function takeBackRecipe(client: Pick<Db, 'rpc'>, joined: string, recipe: string): Promise<void> {
  const { error } = await client.rpc('take_back_recipe', { p_joined: z.uuid().parse(joined), p_recipe: z.uuid().parse(recipe) });
  if (error) throw error;
}

/** Why the database refused: the migration's `raise exception` names. */
export function joinedRefusal(error: unknown): 'not_shared' | 'read_only' | 'too_many_lists' | 'too_many' | 'list_full' | null {
  const message = (error as { message?: unknown } | null)?.message;
  return (['not_shared', 'read_only', 'too_many_lists', 'too_many', 'list_full'] as const).find((m) => m === message) ?? null;
}
