import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { createGift, deleteGift, loadGift, loadGiftListDates, loadGifts, loadGiftStatuses, patchGift, setGiftTags, type StoredGift } from '@cocon/data';
import {
  cleanTags,
  Currency,
  currencyDigits,
  GIFT_NAME_MAX,
  GIFT_NOTE_MAX,
  GIFT_PRICE_MAX_CENTS,
  GIFT_SHOP_MAX,
  GIFT_TAG_MAX,
  GIFT_TAGS_MAX,
  GIFT_URL_MAX,
  hasTag,
  listTags,
  shopUrl,
  type GiftInput,
  type GiftPreviewFailure,
} from '@cocon/schemas';
import { defineTool, ToolError, type ToolContext } from '../../src/tools.js';
import { loadCalendar } from '../calendar/shared.js';
import { byWhom, findList, followed, GiftId, giftLink, GUEST_WORDS, listLink, ListRef, services } from './shared.js';

// Spec 111 FR-005, spec 113: a wish list's items ("gifts" in the tools' names, which stay stable). Who took or chipped in on a gift is never read here (FR-002):
// the database gives assistants a gift's status and what was raised, nothing more.

export const GIFTS_MAX = 50;
/** Items tagged in one call (spec 113). */
const TAG_AT_ONCE = 100;
const GIFT_PHOTO_BUCKET = 'gift-photos';
/** Shop pages read at once (each up to a few seconds). */
const AT_ONCE = 5;

const RECOMMEND =
  'Recommending, comparing or rating items is yours to do from what this returns (prices, notes, most wanted, what’s taken); there’s no tool for it.';

/** A price in the currency's main unit (129.99) as the app stores it: in cents, or whole units for JPY and the like. */
function priceCents(price: number, currency: string | null): number {
  const cents = Math.round(price * 10 ** currencyDigits(currency));
  if (cents > GIFT_PRICE_MAX_CENTS) throw new ToolError('That price is too high. Check it and try again.');
  return cents;
}
/** Said once for every tool that writes tags (spec 113). */
const TAG_HELP =
  'Tags are short labels the family and guests filter the list by: a room ("Living room"), a kind ("Lighting"), a person. Use the list’s own tags (get_gifts › list.tags) when they fit and make a new one only when none does; one to three per item, in the language the list is in.';

const priceOf = (cents: number, currency: string | null) => cents / 10 ** currencyDigits(currency);

const fields = {
  name: z.string().trim().min(1).max(GIFT_NAME_MAX).describe('What it is, short, in the member’s language: "Lego Botanical bonsai".'),
  price: z.number().min(0).max(999_999_999).describe('Its price in the currency’s main unit: 129.99.'),
  currency: Currency.describe('The price’s currency, ISO 4217: "EUR", "USD", "GBP".'),
  url: z.string().trim().min(1).max(GIFT_URL_MAX).describe('The shop’s page for it (https).'),
  image_url: z
    .string()
    .trim()
    .min(1)
    .max(GIFT_URL_MAX)
    .describe('The address of a picture of it (https), the image file itself and not a page: a JPEG, up to 5 MB. Our Cocon keeps its own copy.'),
  note: z
    .string()
    .max(GIFT_NOTE_MAX)
    .describe('Markdown, shown to guests with the gift: size, colour, why it’s a good idea. A summary you wrote (reviews, a rating) starts “From {your name}:”.'),
  most_wanted: z.boolean().describe('The one they want most: shown first, with a mark.'),
  chip_in: z.boolean().describe('Whether guests can chip in on it (when the list takes chip-ins). Left out: the list’s setting.'),
  tags: z
    .array(z.string().trim().min(1).max(GIFT_TAG_MAX))
    .max(GIFT_TAGS_MAX)
    .describe(`The item’s tags: ["Living room", "Lighting"]. Up to ${GIFT_TAGS_MAX}, ${GIFT_TAG_MAX} characters each.`),
};

/** One item as an assistant reads it (FR-005): never who took it or chipped in; out of gift list mode, no status. */
function shownGift(g: StoredGift, giftMode: boolean, status: { taken: boolean; raised_cents: number } | undefined, members: Parameters<typeof byWhom>[2], ctx: Pick<ToolContext, 'appUrl'>, theirs = false) {
  const raised = status?.raised_cents ?? 0;
  return {
    id: g.id,
    name: g.name,
    ...(g.price_cents !== null ? { price: priceOf(g.price_cents, g.currency), currency: g.currency } : {}),
    ...(g.shop_name ? { shop: g.shop_name } : {}),
    ...(g.shop_url ? { url: g.shop_url } : {}),
    ...(g.note ? { note: g.note } : {}),
    tags: g.tags,
    most_wanted: g.most_wanted,
    has_photo: g.photo_path !== null,
    ...(giftMode ? { chip_in: g.chip_in, status: status?.taken ? 'taken' : raised > 0 ? 'chipped_in' : 'needed' } : {}),
    ...(raised > 0 ? { chipped_in_so_far: priceOf(raised, g.currency) } : {}),
    // A followed list's items are its maker's: nobody here added them (spec 115).
    ...(theirs ? {} : { added_by: byWhom(g.created_by, g.source, members) }),
    link: giftLink(ctx, g.list_id, g.id),
  };
}

export const getGiftsTool = defineTool({
  name: 'get_gifts',
  title: 'Read a wish list',
  access: 'read',
  needs: 'lists',
  description: [
    'A wish list’s items and its tags. Each item: name, price and currency, shop and its link, note, tags, most wanted and, when the list is in gift list mode, whether guests can chip in and its status: needed, taken (a guest is getting it) or chipped_in (with the amount so far). Who took it or chipped in is never shown: the family keeps surprises.',
    GUEST_WORDS,
    RECOMMEND,
  ].join('\n'),
  input: z.strictObject({ list_id: ListRef, tag: z.string().trim().min(1).max(GIFT_TAG_MAX).optional().describe('Only items with this tag.') }),
  async run(args, ctx) {
    const list = await findList(ctx, args.list_id, 'gift');
    const [gifts, statuses, dates, cal] = await Promise.all([loadGifts(ctx.db, list.id), loadGiftStatuses(ctx.db, list.id), loadGiftListDates(ctx.db), loadCalendar(ctx)]);
    const giftMode = dates.get(list.id)?.gift_mode ?? true;
    const { tag } = args;
    const ordered = gifts.filter((g) => tag === undefined || hasTag(g, tag)).sort((a, b) => Number(b.most_wanted) - Number(a.most_wanted) || a.position - b.position);
    return {
      list: { id: list.id, name: list.name, ...followed(list), gift_mode: giftMode, event_date: giftMode ? (dates.get(list.id)?.event_date ?? null) : null, tags: listTags(gifts), visibility: list.visibility === 'private' ? 'only_me' : 'family', link: listLink(ctx, list.id) },
      gifts: ordered.map((g) => shownGift(g, giftMode, statuses.get(g.id), cal.members, ctx, list.follows_source !== null)),
      ...(gifts.length === 0 ? { note: 'Nothing on it yet. add_gifts adds items, from shop links or names.' } : ordered.length === 0 ? { note: `Nothing is tagged “${tag}”.` } : {}),
    };
  },
});

/** Said when `image_url` gave nothing to store. */
const PHOTO_UNUSABLE =
  'The picture at image_url couldn’t be used: it has to be the public https address of a JPEG up to 5 MB (not a page, PNG or WebP), the site may block it, or 30 pictures were read this hour. Try another address';

const reasonWords: Record<GiftPreviewFailure, string> = {
  timeout: 'The shop’s page didn’t answer in time.',
  blocked: 'The shop’s page couldn’t be read: the shop may block it, or 30 pages were read this hour (try again later).',
  no_data: 'Nothing usable was found on that page.',
};

const NewGift = z
  .strictObject({
    url: fields.url.optional(),
    image_url: fields.image_url.optional(),
    name: fields.name.optional(),
    price: fields.price.optional(),
    currency: fields.currency.optional(),
    note: fields.note.optional(),
    most_wanted: fields.most_wanted.optional(),
    chip_in: fields.chip_in.optional(),
    tags: fields.tags.optional(),
  })
  .refine((g) => g.url !== undefined || g.name !== undefined, { message: 'Each item needs a url or a name' });
type NewGift = z.output<typeof NewGift>;

/** What one gift becomes: its fields (the assistant's win over the page's), and the photo to fetch. */
async function prepared(ctx: Pick<ToolContext, 'db'>, gift: NewGift): Promise<{ input: Omit<GiftInput, 'chip_in' | 'tags'> & { chip_in?: boolean }; photo: string | null; unread?: GiftPreviewFailure } | { failed: string }> {
  let url: string | null = null;
  let unread: GiftPreviewFailure | undefined;
  let page: { name: string | null; price_cents: number | null; currency: string | null; shop_name: string | null; images: string[] } | null = null;
  if (gift.url !== undefined) {
    url = shopUrl(gift.url);
    if (!url) return { failed: 'That isn’t a shop link (https://…).' };
    const read = await services.preview(ctx, url);
    if (read.ok) {
      page = read.preview;
      unread = read.unread;
    }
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
    ...(unread && gift.name === undefined ? { unread } : {}),
  };
}

/** A photo (the shop's first, or the assistant's `image_url`), stored as the member in the list's folder; null when it can't be had. */
async function storedPhoto(ctx: Pick<ToolContext, 'db' | 'familyId'>, listId: string, url: string): Promise<string | null> {
  const bytes = await services.photo(ctx, url);
  if (!bytes) return null;
  const path = `${ctx.familyId}/${listId}/${randomUUID()}.jpg`;
  const { error } = await ctx.db.storage.from(GIFT_PHOTO_BUCKET).upload(path, bytes, { contentType: 'image/jpeg', upsert: false });
  return error ? null : path;
}

/** The photo at the address an assistant sent; null when it isn't an https address or can't be had. */
async function sentPhoto(ctx: Pick<ToolContext, 'db' | 'familyId'>, listId: string, imageUrl: string): Promise<string | null> {
  const url = shopUrl(imageUrl);
  return url ? storedPhoto(ctx, listId, url) : null;
}

/** `items` through `work`, a few at a time, in order. */
async function inBatches<T, R>(items: readonly T[], work: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += AT_ONCE) out.push(...(await Promise.all(items.slice(i, i + AT_ONCE).map(work))));
  return out;
}

export const addGiftsTool = defineTool({
  name: 'add_gifts',
  title: 'Add items to a wish list',
  access: 'write',
  needs: 'lists',
  openWorld: true,
  description: [
    `Add up to ${GIFTS_MAX} items (products, presents) to a wish list in one go. Each has a shop link (url) and/or a name. With a link, Our Cocon reads the shop’s page for its name, price, shop and first photo; what you send (name, price, currency, note) wins over the page. Some shops refuse to be read: when you know an item’s name and price, send them with its link, and image_url for its picture (it wins over the page’s photo).`,
    `Tag items as you add them when the list has tags, or when you add several of different kinds. ${TAG_HELP}`,
    'Find what the member asked for, then add the ones they pick. Each one says what was added; any that failed say why (fix and send those again).',
    'They show straight away in the app as added via you, and the family can undo it. Reply with the list’s link.',
  ].join('\n'),
  input: z.strictObject({
    list_id: ListRef,
    gifts: z.array(NewGift).min(1).max(GIFTS_MAX, `Add up to ${GIFTS_MAX} items at once; send the rest in another call.`),
  }),
  async run(args, ctx) {
    const list = await findList(ctx, args.list_id, 'gift');
    const [dates, listed] = await Promise.all([loadGiftListDates(ctx.db), loadGifts(ctx.db, list.id)]);
    const chipIn = dates.get(list.id)?.chip_in ?? true;
    // The list's tags, then the ones added on the way: each is written one way on the list.
    const known = listTags(listed);
    const ready = await inBatches(args.gifts, async (gift) => {
      const p = await prepared(ctx, gift);
      if ('failed' in p) return p;
      const sent = gift.image_url === undefined ? null : await sentPhoto(ctx, list.id, gift.image_url);
      // An address that gave nothing: the page's own photo, and the reply says so.
      return { ...p, photo_path: sent ?? (p.photo ? await storedPhoto(ctx, list.id, p.photo) : null), photoUnusable: gift.image_url !== undefined && sent === null };
    });
    const added: { id: string; name: string; tags: string[]; price?: number; currency?: string | null; has_photo: boolean; link: string; check?: string }[] = [];
    const failed: { gift: number; what: string; reason: string }[] = [];
    // Saved one by one, in the order sent (a new gift goes last on the list).
    for (const [i, r] of ready.entries()) {
      const sent = args.gifts[i];
      const what = sent?.name ?? sent?.url ?? `#${i + 1}`;
      if ('failed' in r) {
        failed.push({ gift: i + 1, what, reason: r.failed });
        continue;
      }
      const tags = cleanTags(sent?.tags ?? [], known);
      try {
        const g = await createGift(ctx.db, ctx.familyId, list.id, { ...r.input, tags, chip_in: r.input.chip_in ?? chipIn, photo_path: r.photo_path });
        known.push(...tags.filter((t) => !known.includes(t)));
        const checks = [
          ...(r.unread ? [`${reasonWords[r.unread]} Its name was read from the link: check it, and add its price with update_gift if you know it.`] : []),
          ...(r.photoUnusable ? [`${PHOTO_UNUSABLE} with update_gift.${g.photo_path ? ' It has the shop page’s photo for now.' : ''}`] : []),
        ];
        added.push({
          id: g.id,
          name: g.name,
          tags: g.tags,
          ...(g.price_cents !== null ? { price: priceOf(g.price_cents, g.currency), currency: g.currency } : {}),
          has_photo: g.photo_path !== null,
          link: giftLink(ctx, list.id, g.id),
          ...(checks.length ? { check: checks.join(' ') } : {}),
        });
      } catch (error) {
        if (error instanceof z.ZodError) failed.push({ gift: i + 1, what, reason: 'Something in it isn’t valid: check its name, price, note and tags.' });
        else throw error;
      }
    }
    return {
      list: { id: list.id, name: list.name, tags: listTags([{ tags: known }]), link: listLink(ctx, list.id) },
      added,
      ...(failed.length ? { failed } : {}),
    };
  },
});

export const updateGiftTool = defineTool({
  name: 'update_gift',
  title: 'Change an item',
  access: 'write',
  needs: 'lists',
  openWorld: true,
  description: [
    'Change a wish list’s item: send only what changes (null clears the price or the link; tags replace the item’s tags, [] clears them). To tag several items, use tag_gifts. image_url gives it a picture, in place of the one it has.',
    TAG_HELP,
    `Asked to rate or compare items (from reviews, say)? Write your summary into note, starting “From {your name}:”, and keep what the note already said. ${RECOMMEND}`,
  ].join('\n'),
  input: z.strictObject({
    gift_id: GiftId,
    name: fields.name.optional(),
    price: fields.price.nullable().optional(),
    currency: fields.currency.optional(),
    url: fields.url.nullable().optional(),
    image_url: fields.image_url.optional(),
    note: fields.note.optional(),
    most_wanted: fields.most_wanted.optional(),
    chip_in: fields.chip_in.optional(),
    tags: fields.tags.optional(),
  }),
  async run({ gift_id, ...patch }, ctx) {
    if (Object.values(patch).every((v) => v === undefined)) throw new ToolError('Nothing to change. Send what changes.');
    const gift = await loadGift(ctx.db, gift_id);
    if (!gift) throw new ToolError('That item isn’t on the list any more. Use get_gifts to find it.');
    const currency = patch.currency ?? gift.currency;
    if (patch.price != null && !currency) throw new ToolError('A price needs its currency (EUR, USD…). Send currency too.');
    let url: string | null | undefined;
    if (patch.url !== undefined) {
      url = patch.url === null ? null : shopUrl(patch.url);
      if (url === null && patch.url !== null) throw new ToolError('That isn’t a shop link (https://…).');
    }
    const tags = patch.tags === undefined ? undefined : cleanTags(patch.tags, listTags(await loadGifts(ctx.db, gift.list_id)));
    let photo: string | undefined;
    if (patch.image_url !== undefined) {
      const stored = await sentPhoto(ctx, gift.list_id, patch.image_url);
      if (!stored) throw new ToolError(`${PHOTO_UNUSABLE}, or leave image_url out. Nothing was changed.`);
      photo = stored;
    }
    // The photo it had stays stored while Undo can bring it back; the nightly job removes it after.
    const updated = await patchGift(ctx.db, gift.id, {
      ...(photo !== undefined ? { photo_path: photo } : {}),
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
      ...(tags !== undefined ? { tags } : {}),
    }).catch((error: unknown) => {
      if (error instanceof Error && error.message === 'gift_not_found') throw new ToolError('That item isn’t on the list any more. Use get_gifts to find it.');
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

/** Spec 113: categorises a list in one call. */
export const tagGiftsTool = defineTool({
  name: 'tag_gifts',
  title: 'Tag a wish list’s items',
  access: 'write',
  needs: 'lists',
  openWorld: true,
  description: [
    `Set the tags of up to ${TAG_AT_ONCE} of a wish list’s items in one call, to categorise a long list or tidy its tags. Read the list with get_gifts first.`,
    `What you send replaces each item’s tags: include the ones to keep, send [] to clear them. ${TAG_HELP}`,
    'It shows straight away in the app as done via you, and the family can undo it. Say how you grouped the items, with the list’s link.',
  ].join('\n'),
  input: z.strictObject({
    list_id: ListRef,
    gifts: z
      .array(z.strictObject({ gift_id: GiftId, tags: fields.tags }))
      .min(1)
      .max(TAG_AT_ONCE, `Tag up to ${TAG_AT_ONCE} items at once; send the rest in another call.`),
  }),
  async run(args, ctx) {
    const list = await findList(ctx, args.list_id, 'gift');
    const listed = await loadGifts(ctx.db, list.id);
    const byId = new Map(listed.map((g) => [g.id, g]));
    // An item sent twice keeps its last tags; one that isn't on this list is said, not guessed.
    const wanted = new Map(args.gifts.map((g) => [g.gift_id, g.tags]));
    const missing = [...wanted.keys()].filter((id) => !byId.has(id));
    // Written as the list writes them, except by the items whose tags are all being replaced.
    const known = listTags(listed.filter((g) => !wanted.has(g.id)));
    const changes: { gift: StoredGift; tags: string[] }[] = [];
    for (const [id, sent] of wanted) {
      const gift = byId.get(id);
      if (!gift) continue;
      const tags = cleanTags(sent, known);
      known.push(...tags.filter((t) => !known.includes(t)));
      if (tags.join('\n') !== gift.tags.join('\n')) changes.push({ gift, tags });
    }
    const saved = await inBatches(changes, async ({ gift, tags }) => ({ id: gift.id, ok: await setGiftTags(ctx.db, list.id, gift.id, tags) }));
    missing.push(...saved.filter((s) => !s.ok).map((s) => s.id));
    const after = await loadGifts(ctx.db, list.id);
    return {
      list: { id: list.id, name: list.name, link: listLink(ctx, list.id) },
      tagged: saved.filter((s) => s.ok).length,
      tags: listTags(after).map((tag) => ({ tag, items: after.filter((g) => hasTag(g, tag)).length })),
      untagged: after.filter((g) => g.tags.length === 0).length,
      ...(missing.length ? { not_on_this_list: missing } : {}),
    };
  },
});

export const removeGiftTool = defineTool({
  name: 'remove_gift',
  title: 'Remove an item',
  access: 'delete',
  needs: 'lists',
  openWorld: true,
  description: 'Take an item off its wish list. It goes to Recently deleted: the family can restore it for 30 days. Ask the member before removing one they didn’t name.',
  input: z.strictObject({ gift_id: GiftId }),
  async run(args, ctx) {
    const gift = await loadGift(ctx.db, args.gift_id);
    if (!gift) throw new ToolError('That item isn’t on the list any more. Use get_gifts to find it.');
    await deleteGift(ctx.db, gift.id);
    return { removed: gift.name, note: 'It’s in Recently deleted: the family can restore it from the app for 30 days.', list: listLink(ctx, gift.list_id) };
  },
});
