import { PUBLIC_ABOUT_MAX, PUBLIC_NAME_MAX, type TitleLanguage } from '@cocon/schemas';
import { z } from 'zod';
import type { Db } from './client';

// Specs 112 and 115: what a member does to their own lists for following and sharing with other families.
// Finding, following, copying and syncing go through the `list-sources` Edge Function.

/** FR-011: how many families follow each of the family's public lists, by list id. */
export async function loadPublicFollowers(client: Pick<Db, 'rpc'>): Promise<Record<string, number>> {
  const { data, error } = await client.rpc('public_list_followers');
  if (error) throw error;
  return Object.fromEntries(z.array(z.object({ list_id: z.uuid(), follows: z.int() })).parse(data).map((r) => [r.list_id, r.follows]));
}

/** Why a list couldn't be made public (or changed); anything else is thrown as it is. */
export type PublicRefusal = 'blocked_words' | 'too_many_public' | 'list_blocked';

/** The database's refusal of a public list's words or state (`set_list_public`, or a new name), if it is one. */
export function publicRefusal(error: unknown): PublicRefusal | null {
  const message = (error as { message?: unknown } | null)?.message;
  return message === 'blocked_words' || message === 'too_many_public' || message === 'list_blocked' ? message : null;
}

/** FR-011: the Public list card. `language`: what its titles are read in. */
export async function setListPublic(client: Pick<Db, 'rpc'>, id: string, change: { public: false } | { public: true; name: string; about: string; language: TitleLanguage }): Promise<void> {
  const list = z.uuid().parse(id);
  const { error } = await client.rpc(
    'set_list_public',
    change.public
      ? {
          p_list: list,
          p_public: true,
          p_name: z.string().trim().min(1).max(PUBLIC_NAME_MAX).parse(change.name),
          p_about: z.string().trim().max(PUBLIC_ABOUT_MAX).parse(change.about),
          p_language: change.language,
        }
      : { p_list: list, p_public: false },
  );
  if (error) throw error;
}

/** FR-010 Make it ours: the followed list stays, unlinked, with its titles. */
export async function makeListOurs(client: Pick<Db, 'rpc'>, id: string): Promise<void> {
  const { error } = await client.rpc('make_list_ours', { p_list: z.uuid().parse(id) });
  if (error) throw error;
}

/** FR-011: true for the first who opens a list that isn't shared any more, who is told so. */
export async function takeFollowEnded(client: Pick<Db, 'rpc'>, id: string): Promise<boolean> {
  const { data, error } = await client.rpc('take_follow_ended', { p_list: z.uuid().parse(id) });
  if (error) throw error;
  return data === true;
}

/**
 * Spec 115 FR-015: hides whoever made this public list, for the whole family, and unfollows their
 * lists. The answer is what `showMakers` undoes; it says nothing about the maker.
 */
export async function hideMaker(client: Pick<Db, 'rpc'>, ref: string): Promise<string> {
  const { data, error } = await client.rpc('hide_maker', { p_ref: z.uuid().parse(ref) });
  if (error) throw error;
  return z.uuid().parse(data);
}

/** Undo (`hidden`: that maker, with the lists the family followed), or Show again (all of them). */
export async function showMakers(client: Pick<Db, 'rpc'>, hidden?: string): Promise<void> {
  const { error } = await client.rpc('show_makers', hidden === undefined ? {} : { p_hidden: z.uuid().parse(hidden) });
  if (error) throw error;
}

/** "{n} hidden · Show again". */
export async function loadHiddenMakers(client: Pick<Db, 'rpc'>): Promise<number> {
  const { data, error } = await client.rpc('hidden_makers_count');
  if (error) throw error;
  return z.int().min(0).parse(data);
}

/** What the database says when someone changes what's another family's: a followed recipe or list. */
export const isFollowedRefusal = (error: unknown): boolean => {
  const message = (error as { message?: unknown } | null)?.message;
  return message === 'recipe_followed' || message === 'list_followed';
};
