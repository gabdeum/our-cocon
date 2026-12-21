import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { createGift, deleteGift, loadGift, loadGiftListDates, loadGifts, loadGiftStatuses, patchGift, type StoredGift } from '@cocon/data';
import {
  Currency,
  currencyDigits,
  GIFT_NAME_MAX,
  GIFT_NOTE_MAX,
  GIFT_PRICE_MAX_CENTS,
  GIFT_SHOP_MAX,
  GIFT_URL_MAX,
  shopUrl,
  type GiftInput,
  type GiftPreviewFailure,
} from '@cocon/schemas';
import { defineTool, ToolError, type ToolContext } from '../../src/tools.js';
import { loadCalendar } from '../calendar/shared.js';
import { byWhom, findList, GiftId, giftLink, listLink, ListRef, services } from './shared.js';

// Spec 111 FR-005: a gift list's gifts. Who took or chipped in on a gift is never read here (FR-002):
// the database gives assistants a gift's status and what was raised, nothing more.

export const GIFTS_MAX = 50;
const GIFT_PHOTO_BUCKET = 'gift-photos';
/** Shop pages read at once (each up to a few seconds). */
const AT_ONCE = 5;

const RECOMMEND =
  'Recommending, comparing or rating gifts is yours to do from what this returns (prices, notes, most wanted, what’s taken); there’s no tool for it.';

/** A price in the currency's main unit (129.99) as the app stores it: in cents, or whole units for JPY and the like. */
function priceCents(price: number, currency: string | null): number {
  const cents = Math.round(price * 10 ** currencyDigits(currency));
  if (cents > GIFT_PRICE_MAX_CENTS) throw new ToolError('That price is too high. Check it and try again.');
  return cents;
}
const priceOf = (cents: number, currency: string | null) => cents / 10 ** currencyDigits(currency);

const fields = {
  name: z.string().trim().min(1).max(GIFT_NAME_MAX).describe('What it is, short: "Lego Botanical bonsai".'),
  price: z.number().min(0).max(999_999_999).describe('Its price in the currency’s main unit: 129.99.'),
  currency: Currency.describe('The price’s currency, ISO 4217: "EUR", "USD", "GBP".'),
  url: z.string().trim().min(1).max(GIFT_URL_MAX).describe('The shop’s page for it (https).'),
  note: z
    .string()
    .max(GIFT_NOTE_MAX)
    .describe('Markdown, shown to guests with the gift: size, colour, why it’s a good idea. A summary you wrote (reviews, a rating) starts “From {your name}:”.'),
  most_wanted: z.boolean().describe('The one they want most: shown first, with a mark.'),
  chip_in: z.boolean().describe('Whether guests can chip in on it (when the list takes chip-ins). Left out: the list’s setting.'),
};

/** One gift as an assistant reads it (FR-005): never who took it or chipped in. */
function shownGift(g: StoredGift, status: { taken: boolean; raised_cents: number } | undefined, members: Parameters<typeof byWhom>[2], ctx: Pick<ToolContext, 'appUrl'>) {
  const raised = status?.raised_cents ?? 0;
  return {
    id: g.id,
    name: g.name,
    ...(g.price_cents !== null ? { price: priceOf(g.price_cents, g.currency), currency: g.currency } : {}),
    ...(g.shop_name ? { shop: g.shop_name } : {}),
    ...(g.shop_url ? { url: g.shop_url } : {}),
    ...(g.note ? { note: g.note } : {}),
    most_wanted: g.most_wanted,
    chip_in: g.chip_in,
    has_photo: g.photo_path !== null,
    status: status?.taken ? 'taken' : raised > 0 ? 'chipped_in' : 'needed',
    ...(raised > 0 ? { chipped_in_so_far: priceOf(raised, g.currency) } : {}),
    added_by: byWhom(g.created_by, g.source, members),
    link: giftLink(ctx, g.list_id, g.id),
  };
}

export const getGiftsTool = defineTool({
  name: 'get_gifts',
  title: 'Read a gift list',
  access: 'read',
  needs: 'lists',
  description: [
    'A gift list’s gifts: name, price and currency, shop and its link, note, most wanted, whether guests can chip in, and status: needed, taken (a guest is getting it) or chipped_in (with the amount so far). Who took it or chipped in is never shown: the family keeps surprises.',
    RECOMMEND,
  ].join('\n'),
  input: z.strictObject({ list_id: ListRef }),
  async run(args, ctx) {
    const list = await findList(ctx, args.list_id, 'gift');
    const [gifts, statuses, dates, cal] = await Promise.all([loadGifts(ctx.db, list.id), loadGiftStatuses(ctx.db, list.id), loadGiftListDates(ctx.db), loadCalendar(ctx)]);
    const ordered = [...gifts].sort((a, b) => Number(b.most_wanted) - Number(a.most_wanted) || a.position - b.position);
    return {
      list: { id: list.id, name: list.name, event_date: dates.get(list.id)?.event_date ?? null, visibility: list.visibility === 'private' ? 'only_me' : 'family', link: listLink(ctx, list.id) },
      gifts: ordered.map((g) => shownGift(g, statuses.get(g.id), cal.members, ctx)),
      ...(gifts.length === 0 ? { note: 'No gifts yet. add_gifts adds them, from shop links or names.' } : {}),
    };
  },
});

const reasonWords: Record<GiftPreviewFailure, string> = {
  timeout: 'The shop’s page didn’t answer in time.',
  blocked: 'The shop’s page couldn’t be read: the shop may block it, or 30 pages were read this hour (try again later).',
  no_data: 'Nothing usable was found on that page.',
};

const NewGift = z
  .strictObject({
    url: fields.url.optional(),
    name: fields.name.optional(),
    price: fields.price.optional(),
    currency: fields.currency.optional(),
    note: fields.note.optional(),
    most_wanted: fields.most_wanted.optional(),
    chip_in: fields.chip_in.optional(),
  })
  .refine((g) => g.url !== undefined || g.name !== undefined, { message: 'Each gift needs a url or a name' });
type NewGift = z.output<typeof NewGift>;

/** What one gift becomes: its fields (the assistant's win over the page's), and the photo to fetch. */
async function prepared(ctx: Pick<ToolContext, 'db'>, gift: NewGift): Promise<{ input: Omit<GiftInput, 'chip_in'> & { chip_in?: boolean }; photo: string | null } | { failed: string }> {
  let url: string | null = null;
  let page: { name: string | null; price_cents: number | null; currency: string | null; shop_name: string | null; images: string[] } | null = null;
  if (gift.url !== undefined) {
    url = shopUrl(gift.url);
    if (!url) return { failed: 'That isn’t a shop link (https://…).' };
    const read = await services.preview(ctx, url);
    if (read.ok) page = read.preview;
    // FR-005 Warnings: the page couldn't be read; with no name of the assistant's, nothing to add.
    else if (gift.name === undefined) return { failed: `${reasonWords[read.reason]} Send its name (and price) with the link.` };
  }
  const name = (gift.name ?? page?.name ?? '').trim().slice(0, GIFT_NAME_MAX);
  if (!name) return { failed: 'No name was found on that page. Send its name with the link.' };
  const currency = gift.currency ?? (gift.price !== undefined ? null : page?.currency) ?? null;
  if (gift.price !== undefined && !currency) return { failed: 'A price needs its currency (EUR, USD…).' };
  const cents = gift.price !== undefined ? priceCents(gift.price, currency) : (page?.price_cents ?? null);
  return {
    input: {
      name,
      price_cents: cents,
      currency: cents === null ? null : currency,
      shop_url: url,
      shop_name: page?.shop_name?.slice(0, GIFT_SHOP_MAX) ?? (url ? new URL(url).hostname.replace(/^www\./, '').slice(0, GIFT_SHOP_MAX) : null),
      photo_path: null,
      note: gift.note ?? '',
      most_wanted: gift.most_wanted ?? false,
      ...(gift.chip_in !== undefined ? { chip_in: gift.chip_in } : {}),
    },
    photo: page?.images[0] ?? null,
  };
}

/** The shop's first photo, stored as the member in the list's folder; null when it can't be had. */
async function storedPhoto(ctx: Pick<ToolContext, 'db' | 'familyId'>, listId: string, url: string): Promise<string | null> {
  const bytes = await services.photo(ctx, url);
  if (!bytes) return null;
  const path = `${ctx.familyId}/${listId}/${randomUUID()}.jpg`;
  const { error } = await ctx.db.storage.from(GIFT_PHOTO_BUCKET).upload(path, bytes, { contentType: 'image/jpeg', upsert: false });
  return error ? null : path;
}

/** `items` through `work`, a few at a time, in order. */
async function inBatches<T, R>(items: readonly T[], work: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += AT_ONCE) out.push(...(await Promise.all(items.slice(i, i + AT_ONCE).map(work))));
  return out;
}

export const addGiftsTool = defineTool({
  name: 'add_gifts',
  title: 'Add gifts to a gift list',
  access: 'write',
  needs: 'lists',
  description: [
    `Add up to ${GIFTS_MAX} gifts to a gift list in one go. Each has a shop link (url) and/or a name. With a link, Our Cocon reads the shop’s page for its name, price, shop and first photo; what you send (name, price, currency, note) wins over the page.`,
    'Find gifts the member asked for, then add the ones they pick. Each one says what was added; any that failed say why (fix and send those again).',
    'They show straight away in the app as added via you, and the family can undo it. Reply with the list’s link.',
  ].join('\n'),
  input: z.strictObject({
    list_id: ListRef,
    gifts: z.array(NewGift).min(1).max(GIFTS_MAX, `Add up to ${GIFTS_MAX} gifts at once; send the rest in another call.`),
  }),
  async run(args, ctx) {
    const list = await findList(ctx, args.list_id, 'gift');
    const chipIn = (await loadGiftListDates(ctx.db)).get(list.id)?.chip_in ?? true;
    const ready = await inBatches(args.gifts, async (gift) => {
      const p = await prepared(ctx, gift);
      if ('failed' in p) return p;
      return { ...p, photo_path: p.photo ? await storedPhoto(ctx, list.id, p.photo) : null };
    });
    const added: { name: string; price?: number; currency?: string | null; has_photo: boolean; link: string }[] = [];
    const failed: { gift: number; what: string; reason: string }[] = [];
    // Saved one by one, in the order sent (a new gift goes last on the list).
    for (const [i, r] of ready.entries()) {
      const sent = args.gifts[i];
      const what = sent?.name ?? sent?.url ?? `#${i + 1}`;
      if ('failed' in r) {
        failed.push({ gift: i + 1, what, reason: r.failed });
        continue;
      }
      try {
        const g = await createGift(ctx.db, ctx.familyId, list.id, { ...r.input, chip_in: r.input.chip_in ?? chipIn, photo_path: r.photo_path });
        added.push({
          name: g.name,
          ...(g.price_cents !== null ? { price: priceOf(g.price_cents, g.currency), currency: g.currency } : {}),
          has_photo: g.photo_path !== null,
          link: giftLink(ctx, list.id, g.id),
        });
      } catch (error) {
        if (error instanceof z.ZodError) failed.push({ gift: i + 1, what, reason: 'Something in it isn’t valid: check its name, price and note.' });
        else throw error;
      }
    }
    return {
      list: { id: list.id, name: list.name, link: listLink(ctx, list.id) },
      added,
      ...(failed.length ? { failed } : {}),
    };
  },
});

export const updateGiftTool = defineTool({
  name: 'update_gift',
  title: 'Change a gift',
  access: 'write',
  needs: 'lists',
  description: [
    'Change a gift: send only what changes (null clears the price or the link).',
    `Asked to rate or compare gifts (from reviews, say)? Write your summary into note, starting “From {your name}:”, and keep what the note already said. ${RECOMMEND}`,
  ].join('\n'),
  input: z.strictObject({
    gift_id: GiftId,
    name: fields.name.optional(),
    price: fields.price.nullable().optional(),
    currency: fields.currency.optional(),
    url: fields.url.nullable().optional(),
    note: fields.note.optional(),
    most_wanted: fields.most_wanted.optional(),
    chip_in: fields.chip_in.optional(),
  }),
  async run({ gift_id, ...patch }, ctx) {
    if (Object.values(patch).every((v) => v === undefined)) throw new ToolError('Nothing to change. Send what changes.');
    const gift = await loadGift(ctx.db, gift_id);
    if (!gift) throw new ToolError('That gift isn’t on the list any more. Use get_gifts to find it.');
    const currency = patch.currency ?? gift.currency;
    if (patch.price != null && !currency) throw new ToolError('A price needs its currency (EUR, USD…). Send currency too.');
    let url: string | null | undefined;
    if (patch.url !== undefined) {
      url = patch.url === null ? null : shopUrl(patch.url);
      if (url === null && patch.url !== null) throw new ToolError('That isn’t a shop link (https://…).');
    }
    const updated = await patchGift(ctx.db, gift.id, {
      ...(patch.name !== undefined ? { name: patch.name } : {}),
      ...(patch.price !== undefined
        ? { price_cents: patch.price === null ? null : priceCents(patch.price, currency), currency: patch.price === null ? null : currency }
        : patch.currency !== undefined && gift.price_cents !== null
          ? { currency: patch.currency }
          : {}),
      ...(url !== undefined ? { shop_url: url } : {}),
      ...(patch.note !== undefined ? { note: patch.note } : {}),
      ...(patch.most_wanted !== undefined ? { most_wanted: patch.most_wanted } : {}),
      ...(patch.chip_in !== undefined ? { chip_in: patch.chip_in } : {}),
    }).catch((error: unknown) => {
      if (error instanceof Error && error.message === 'gift_not_found') throw new ToolError('That gift isn’t on the list any more. Use get_gifts to find it.');
      throw error;
    });
    return {
      id: updated.id,
      name: updated.name,
      changed: Object.keys(patch).filter((k) => patch[k as keyof typeof patch] !== undefined),
      link: giftLink(ctx, updated.list_id, updated.id),
    };
  },
});

export const removeGiftTool = defineTool({
  name: 'remove_gift',
  title: 'Remove a gift',
  access: 'delete',
  needs: 'lists',
  description: 'Take a gift off its list. It goes to Recently deleted: the family can restore it for 30 days. Ask the member before removing one they didn’t name.',
  input: z.strictObject({ gift_id: GiftId }),
  async run(args, ctx) {
    const gift = await loadGift(ctx.db, args.gift_id);
    if (!gift) throw new ToolError('That gift isn’t on the list any more. Use get_gifts to find it.');
    await deleteGift(ctx.db, gift.id);
    return { removed: gift.name, note: 'It’s in Recently deleted: the family can restore it from the app for 30 days.', list: listLink(ctx, gift.list_id) };
  },
});
