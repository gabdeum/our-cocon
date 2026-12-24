import { z } from 'zod';
import { loadBriefList, loadBriefLists, type BriefList } from '@cocon/data';
import {
  GiftPreview,
  GiftPreviewFailure,
  normalizeText,
  TitleDetails,
  TitleSearchResult,
  type ListType,
  type TitleKind,
} from '@cocon/schemas';
import { ToolError, type ToolContext } from '../../src/tools.js';

// Spec 111: what the list tools share: finding a list, links, and the two server functions they
// call as the member (`gift-preview` for shop pages, `titles` for the film database).

/** A list's page in the app (design/flows.md: `/lists/[id]`). */
export const listLink = (ctx: Pick<ToolContext, 'appUrl'>, id: string) => `${ctx.appUrl}/lists/${id}`;
export const giftLink = (ctx: Pick<ToolContext, 'appUrl'>, listId: string, id: string) => `${ctx.appUrl}/lists/${listId}/gifts/${id}`;
export const titleLink = (ctx: Pick<ToolContext, 'appUrl'>, listId: string, id: string) => `${ctx.appUrl}/lists/${listId}/titles/${id}`;

/** How a type reads in a sentence. */
export const typeWords: Record<ListType, string> = { classic: 'list', gift: 'wish list', movie: 'movies & series list' };

export const ListRef = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .describe('The list’s id from list_lists (its exact name works too).');
export const GiftId = z.uuid({ error: 'Use an item’s id from get_gifts.' }).describe('The item’s id, from get_gifts.');
export const TitleId = z.uuid({ error: 'Use a title id from get_titles.' }).describe('The title’s id, from get_titles.');

const isId = (value: string) => z.uuid().safeParse(value).success;

/**
 * The list a reference means, of the type a tool works on: by id, or by its exact name (case and
 * accents ignored). Each refusal says what to do: "No wish list named “Mamie”. These exist: …".
 */
export async function findList(ctx: Pick<ToolContext, 'db'>, ref: string, type?: ListType): Promise<BriefList> {
  const what = type ? typeWords[type] : 'list';
  if (isId(ref)) {
    const list = await loadBriefList(ctx.db, ref);
    if (!list) throw new ToolError('That list isn’t there any more. Use list_lists to find it.');
    if (type && list.type !== type) throw new ToolError(`“${list.name}” is a ${typeWords[list.type]}, not a ${what}. ${toolsFor[list.type]}`);
    return list;
  }
  const lists = (await loadBriefLists(ctx.db)).filter((l) => !type || l.type === type);
  const wanted = normalizeText(ref);
  const named = lists.filter((l) => normalizeText(l.name) === wanted);
  if (named.length === 1 && named[0]) return named[0];
  if (named.length > 1) throw new ToolError(`Several ${what}s are named “${ref}”. Use the id of the one you mean, from list_lists.`);
  const names = lists.map((l) => `“${l.name}”`).slice(0, 20);
  throw new ToolError(
    names.length ? `No ${what} named “${ref}”. These exist: ${names.join(', ')}.` : `There’s no ${what} yet. Create one with create_list.`,
  );
}

/** The tools that read a type, for a refusal. */
const toolsFor: Record<ListType, string> = {
  classic: 'Use get_list and update_list for it.',
  gift: 'Use get_gifts, add_gifts, tag_gifts, update_gift and remove_gift for it.',
  movie: 'Use get_titles, add_titles, mark_watched and remove_title for it.',
};

/** "Eva", or "Eva via ChatGPT" when an assistant did it. */
export function byWhom(userId: string | null, source: string, members: readonly { user_id: string | null; name: string }[]): string {
  const name = members.find((m) => m.user_id === userId)?.name ?? 'A former member';
  return source === 'app' ? name : `${name} via ${assistantName(source)}`;
}

const ASSISTANTS: Record<string, string> = { claude: 'Claude', chatgpt: 'ChatGPT', gemini: 'Gemini' };
export const assistantName = (source: string) => ASSISTANTS[source] ?? 'an AI assistant';

// --- The server functions, as the member ------------------------------------------------------------

/** The gift-photos bucket's limit (spec 107). */
const PHOTO_MAX_BYTES = 5 * 1024 * 1024;

/**
 * The photo gift-preview read, as bytes to store, or null. The app resizes any photo to a JPEG; the
 * server can't, so it keeps JPEGs only (the bucket's type), checked from the bytes (the shop says
 * what it sends) and no bigger than the bucket takes.
 */
export function keptPhoto(answer: unknown): Uint8Array | null {
  const a = answer as { status?: unknown; type?: unknown; data?: unknown } | null;
  if (a?.status !== 'ok' || a.type !== 'image/jpeg' || typeof a.data !== 'string') return null;
  const bytes = new Uint8Array(Buffer.from(a.data, 'base64'));
  const jpeg = bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  return jpeg && bytes.length <= PHOTO_MAX_BYTES ? bytes : null;
}

export type PreviewResult = { ok: true; preview: GiftPreview; /** The page couldn't be read: only the name in its address. */ unread?: GiftPreviewFailure } | { ok: false; reason: GiftPreviewFailure };
export type TitlesFailure = 'unavailable' | 'too_many' | 'not_found';

/** The shop and film database calls, replaced in tests (they reach the internet). */
export interface ListServices {
  preview(ctx: Pick<ToolContext, 'db'>, url: string): Promise<PreviewResult>;
  /** The photo's bytes when it's a JPEG the app can show; null otherwise. */
  photo(ctx: Pick<ToolContext, 'db'>, url: string): Promise<Uint8Array | null>;
  search(ctx: Pick<ToolContext, 'db'>, query: string): Promise<{ ok: true; result: TitleSearchResult } | { ok: false; reason: TitlesFailure }>;
  details(ctx: Pick<ToolContext, 'db'>, title: { tmdb_id: number; kind: TitleKind }): Promise<{ ok: true; details: TitleDetails } | { ok: false; reason: TitlesFailure }>;
}

/** The function's refusal, from its status; anything else reads as unavailable (as the app does). */
async function titlesFailure(error: unknown): Promise<TitlesFailure> {
  const context = (error as { context?: unknown } | null)?.context;
  if (context instanceof Response) {
    const body = (await context.json().catch(() => null)) as { status?: unknown } | null;
    if (body?.status === 'too_many' || body?.status === 'not_found') return body.status;
  }
  return 'unavailable';
}

export const services: ListServices = {
  async preview(ctx, url) {
    try {
      const { data, error } = await ctx.db.functions.invoke('gift-preview', { body: { op: 'preview', url } });
      if (error) return { ok: false, reason: (error as { name?: string }).name === 'FunctionsHttpError' ? 'blocked' : 'timeout' };
      const answer = (data ?? {}) as { status?: unknown; preview?: unknown; reason?: unknown; unread?: unknown };
      if (answer.status === 'ok') {
        const unread = GiftPreviewFailure.safeParse(answer.unread);
        const preview = GiftPreview.safeParse(answer.preview);
        return preview.success ? { ok: true, preview: preview.data, ...(unread.success ? { unread: unread.data } : {}) } : { ok: false, reason: 'no_data' };
      }
      return { ok: false, reason: GiftPreviewFailure.catch('no_data').parse(answer.reason) };
    } catch {
      return { ok: false, reason: 'timeout' };
    }
  },
  async photo(ctx, url) {
    try {
      const { data, error } = await ctx.db.functions.invoke('gift-preview', { body: { op: 'photo', url } });
      return keptPhoto(error ? null : data);
    } catch {
      return null;
    }
  },
  async search(ctx, query) {
    try {
      const { data, error } = await ctx.db.functions.invoke('titles', { body: { op: 'search', query, language: 'en' } });
      if (error) return { ok: false, reason: await titlesFailure(error) };
      const parsed = TitleSearchResult.safeParse(data);
      return parsed.success ? { ok: true, result: parsed.data } : { ok: false, reason: 'unavailable' };
    } catch {
      return { ok: false, reason: 'unavailable' };
    }
  },
  async details(ctx, title) {
    try {
      const { data, error } = await ctx.db.functions.invoke('titles', { body: { op: 'details', ...title, language: 'en' } });
      if (error) return { ok: false, reason: await titlesFailure(error) };
      const parsed = TitleDetails.safeParse(data);
      return parsed.success ? { ok: true, details: parsed.data } : { ok: false, reason: 'unavailable' };
    } catch {
      return { ok: false, reason: 'unavailable' };
    }
  },
};

export const titlesWords: Record<TitlesFailure, string> = {
  unavailable: 'The film database isn’t answering right now. Try again in a few minutes.',
  too_many: 'Too many film database searches this hour. Try again in an hour.',
  not_found: 'The film database doesn’t have it.',
};
