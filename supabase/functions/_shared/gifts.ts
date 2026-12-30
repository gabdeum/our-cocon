// Generated from packages/schemas by `node scripts/function-schemas.mjs` (spec 090). Do not edit by hand.
import { z } from 'npm:zod@4.6.7';

// Spec 107: gift lists. A gift list's settings (FR-002), its gifts (FR-001), the ways guests can
// chip in and the links they open (FR-008, FR-009). Shared by the app, the gift-preview function's
// answer and, from spec 108, the shared-list endpoint (which builds the guests' pay links).
// Limits match supabase/migrations/*_gifts.sql.

// --- Ways to chip in (FR-008) --------------------------------------------------------------------

/** The apps guests can chip in with, in the picker's order. Their names aren't translated (FR-012). */
export const ChipInApp = z.enum(['paypal', 'venmo', 'revolut', 'lydia', 'mercado_pago', 'other', 'wero', 'bizum', 'zelle']);
export type ChipInApp = z.infer<typeof ChipInApp>;

/**
 * What a guest gets (FR-008): 'fill' opens the app with the amount filled in, 'link' opens the
 * family's pay link (the guest types the amount), 'copy' shows a number or email to copy.
 */
export type ChipInKind = 'fill' | 'link' | 'copy';

/** What the value is: a username, an https link, a phone, or a phone or email. */
type ChipInValue = 'username' | 'link' | 'phone' | 'phone_or_email';

export const CHIP_IN_APPS: Readonly<Record<ChipInApp, { name: string; kind: ChipInKind; value: ChipInValue; host?: string }>> = {
  paypal: { name: 'PayPal', kind: 'fill', value: 'username' },
  venmo: { name: 'Venmo', kind: 'fill', value: 'username' },
  revolut: { name: 'Revolut', kind: 'link', value: 'link', host: 'revolut.me' },
  lydia: { name: 'Lydia', kind: 'link', value: 'link' },
  mercado_pago: { name: 'Mercado Pago', kind: 'link', value: 'link' },
  other: { name: 'Another app', kind: 'link', value: 'link' },
  wero: { name: 'Wero', kind: 'copy', value: 'phone_or_email' },
  bizum: { name: 'Bizum', kind: 'copy', value: 'phone' },
  zelle: { name: 'Zelle', kind: 'copy', value: 'phone_or_email' },
};

/**
 * The picker's order (OC-GiftChipInAdd, changed 2026-12-18): Custom (any app) first, then by
 * region (everywhere, the United States, Europe, France, Spain, Latin America), and within a
 * region the apps that fill in the amount before pay links, then the ones guests copy a number for.
 */
export const CHIP_IN_ORDER: readonly ChipInApp[] = ['other', 'paypal', 'venmo', 'zelle', 'revolut', 'wero', 'lydia', 'bizum', 'mercado_pago'];

/** An app is offered once, except Another app. */
export const chipInAppRepeats = (app: ChipInApp) => app === 'other';

const USERNAME = /^[A-Za-z0-9_.-]{1,40}$/;
const PHONE = /^\+?[0-9][0-9 ().-]{4,22}[0-9]$/;
const LINK_MAX = 300;

/** Why a way's value can't be saved: the field's error says which. */
export type ChipInValueError = 'empty' | 'username' | 'link' | 'phone' | 'phone_or_email';

/**
 * FR-008's validation, forgiving what people paste: "@name" or a PayPal.Me / Venmo link gives the
 * name; "revolut.me/name" gets its https. The value to store, or why not.
 */
export function chipInValue(app: ChipInApp, raw: string): { value: string } | { error: ChipInValueError } {
  const text = raw.trim();
  if (!text) return { error: 'empty' };
  const def = CHIP_IN_APPS[app];
  switch (def.value) {
    case 'username': {
      const name = text
        .replace(/^https?:\/\//i, '')
        .replace(/^(www\.)?(paypal\.me|paypal\.com\/paypalme|venmo\.com)\//i, '')
        .replace(/^@/, '')
        .replace(/\/.*$/, '');
      return USERNAME.test(name) ? { value: name } : { error: 'username' };
    }
    case 'link': {
      const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`;
      const url = safeUrl(withScheme);
      if (!url || url.protocol !== 'https:' || url.username || url.password || withScheme.length > LINK_MAX || /\s/.test(text)) return { error: 'link' };
      if (def.host && url.hostname !== def.host && url.hostname !== `www.${def.host}`) return { error: 'link' };
      return { value: url.toString() };
    }
    case 'phone':
      return isPhone(text) ? { value: text } : { error: 'phone' };
    case 'phone_or_email':
      return isPhone(text) || z.email().safeParse(text).success ? { value: text } : { error: 'phone_or_email' };
  }
}

function isPhone(text: string): boolean {
  return PHONE.test(text) && text.replace(/\D/g, '').length >= 6;
}

function safeUrl(text: string): URL | null {
  try {
    return new URL(text);
  } catch {
    return null;
  }
}

/** One way to chip in: the app and its value (FR-008). `id` keeps two "Another app" apart. */
export const ChipInWay = z.strictObject({
  id: z.uuid(),
  app: ChipInApp,
  value: z.string().min(1).max(LINK_MAX),
});
export type ChipInWay = z.infer<typeof ChipInWay>;

/** A way whose value checks out (stored ways always do; an old one that doesn't is left out). */
export const isValidWay = (way: ChipInWay) => {
  const r = chipInValue(way.app, way.value);
  return 'value' in r && r.value === way.value;
};

/**
 * FR-009: the link a guest's button opens, the amount and the note filled in where the app takes
 * them (`amount` in the currency's units, e.g. 32.5). Null for the Copy kind: guests copy the value.
 * The Venmo link is undocumented: if it stops working, Venmo moves to the Copy kind (Decisions).
 */
export function chipInLink(way: Pick<ChipInWay, 'app' | 'value'>, options: { amount: number; currency: string; note: string }): string | null {
  const ok = chipInValue(way.app, way.value);
  if (!('value' in ok)) return null;
  const amount = Number.isFinite(options.amount) && options.amount > 0 ? options.amount : 0;
  const shown = Number.isInteger(amount) ? String(amount) : amount.toFixed(2);
  switch (way.app) {
    case 'paypal':
      return amount > 0 ? `https://paypal.me/${encodeURIComponent(ok.value)}/${shown}${/^[A-Z]{3}$/.test(options.currency) ? options.currency : ''}` : `https://paypal.me/${encodeURIComponent(ok.value)}`;
    case 'venmo': {
      const query = new URLSearchParams({ txn: 'pay', ...(amount > 0 ? { amount: shown } : {}), note: options.note });
      return `https://venmo.com/${encodeURIComponent(ok.value)}?${query.toString().replace(/\+/g, '%20')}`;
    }
    default:
      return CHIP_IN_APPS[way.app].kind === 'link' ? ok.value : null;
  }
}

// --- A gift list's settings (FR-002) ---------------------------------------------------------------

export const GiftLayout = z.enum(['boxes', 'list']);
export type GiftLayout = z.infer<typeof GiftLayout>;

export const GIFT_WAYS_MAX = 12;
export const DELIVERY_ADDRESS_MAX = 300;
export const DELIVERY_PHONE_MAX = 40;

const Day = z.iso.date();

export const GiftDelivery = z.strictObject({
  name: z.string().trim().max(120).optional(),
  address: z.string().trim().max(DELIVERY_ADDRESS_MAX).optional(),
  phone: z.string().trim().max(DELIVERY_PHONE_MAX).optional(),
});
export type GiftDelivery = z.infer<typeof GiftDelivery>;

/** What `lists.settings` holds for a gift list. Every field has its default (FR-002). */
export const GiftListSettings = z.object({
  /**
   * Spec 113: gift list mode. On, guests take things, chip in and get the delivery details; off,
   * it's a plain wish list and its link is view only. Lists from before have no value: on.
   */
  gift_mode: z.boolean().default(true),
  event_date: Day.nullable().optional(),
  layout: GiftLayout.default('list'),
  /** Spec 113: no switch any more; a list whose family turned it off before keeps showing who. */
  surprise: z.boolean().default(true),
  chip_in: z.boolean().default(true),
  ways: z.array(ChipInWay).max(GIFT_WAYS_MAX).default([]),
  delivery: GiftDelivery.default({}),
  /** When the family closed the list: guests can only look, and Surprise mode shows who. Null: open. */
  closed_at: z.iso.datetime({ offset: true }).nullable().default(null),
});
export type GiftListSettings = z.infer<typeof GiftListSettings>;

/** One setting at a time (`set_list_settings` merges it into the others). */
export const GiftSettingsPatch = z.strictObject({
  gift_mode: z.boolean().optional(),
  event_date: Day.nullable().optional(),
  layout: GiftLayout.optional(),
  surprise: z.boolean().optional(),
  chip_in: z.boolean().optional(),
  ways: z.array(ChipInWay).max(GIFT_WAYS_MAX).optional(),
  delivery: GiftDelivery.optional(),
  closed_at: z.iso.datetime({ offset: true }).nullable().optional(),
});
export type GiftSettingsPatch = z.infer<typeof GiftSettingsPatch>;

/**
 * A stored gift list's settings, each field on its own: one that doesn't check out (an older or
 * hand-edited value) falls back to its default instead of losing the others.
 */
export function giftListSettings(raw: unknown): GiftListSettings {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const field = <T>(schema: z.ZodType<T>, value: unknown, fallback: T): T => {
    const r = schema.safeParse(value);
    return r.success ? r.data : fallback;
  };
  const ways = Array.isArray(source.ways) ? source.ways.flatMap((w) => field(ChipInWay.nullable(), w, null) ?? []).filter(isValidWay) : [];
  return {
    gift_mode: field(z.boolean(), source.gift_mode, true),
    event_date: field(Day.nullable(), source.event_date ?? null, null),
    layout: field(GiftLayout, source.layout, 'list'),
    surprise: field(z.boolean(), source.surprise, true),
    chip_in: field(z.boolean(), source.chip_in, true),
    ways: ways.slice(0, GIFT_WAYS_MAX),
    delivery: field(GiftDelivery, source.delivery ?? {}, {}),
    closed_at: field(z.iso.datetime({ offset: true }).nullable(), source.closed_at ?? null, null),
  };
}

/** FR-002: chipping in is on only once there's a way to chip in. */
export const chipInEffective = (s: Pick<GiftListSettings, 'chip_in' | 'ways'>) => s.chip_in && s.ways.length > 0;

/** The new list's settings: what FR-002 says until someone changes them. */
export const newGiftListSettings = (): GiftListSettings => GiftListSettings.parse({});

/** What guests see of who takes what matters only until the date: the family learns who after it (spec 113). */
export const keepsSurprise = (s: Pick<GiftListSettings, 'gift_mode' | 'surprise' | 'event_date' | 'closed_at'>, today: string) =>
  s.gift_mode && s.surprise && !s.closed_at && Boolean(s.event_date) && (s.event_date ?? '') >= today;

// --- A gift (FR-001) -------------------------------------------------------------------------------

export const GIFT_NAME_MAX = 120;
export const GIFT_NOTE_MAX = 1000;
export const GIFT_SHOP_MAX = 80;
export const GIFT_URL_MAX = 2048;
export const GIFT_PRICE_MAX_CENTS = 99_999_999_999;

export const GiftName = z.string().trim().min(1).max(GIFT_NAME_MAX);
export const Currency = z.string().regex(/^[A-Z]{3}$/);

/** A shop link: https only (FR-001). Accepts "shop.com/x" and adds the https. */
export function shopUrl(raw: string): string | null {
  const text = raw.trim();
  if (!text || /\s/.test(text)) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`;
  const url = safeUrl(withScheme);
  if (!url || url.protocol !== 'https:' || url.username || url.password || !url.hostname.includes('.')) return null;
  const out = url.toString();
  return out.length <= GIFT_URL_MAX ? out : null;
}

/** Spec 113: an item's tags. Limits match the migration's `_gift_tags_ok`. */
export const GIFT_TAG_MAX = 30;
export const GIFT_TAGS_MAX = 10;
export const GiftTag = z.string().trim().min(1).max(GIFT_TAG_MAX).regex(/^\P{Cc}+$/u);
export const GiftTags = z
  .array(GiftTag)
  .max(GIFT_TAGS_MAX)
  .refine((tags) => new Set(tags.map((t) => t.toLowerCase())).size === tags.length, 'Each tag once');

export const GiftInput = z.strictObject({
  name: GiftName,
  price_cents: z.int().min(0).max(GIFT_PRICE_MAX_CENTS).nullable(),
  currency: Currency.nullable(),
  shop_url: z.string().max(GIFT_URL_MAX).regex(/^https:\/\/\S+$/).nullable(),
  shop_name: z.string().trim().min(1).max(GIFT_SHOP_MAX).nullable(),
  photo_path: z.string().nullable(),
  note: z.string().max(GIFT_NOTE_MAX),
  most_wanted: z.boolean(),
  chip_in: z.boolean(),
  tags: GiftTags,
});
export type GiftInput = z.infer<typeof GiftInput>;

/** Currencies written without cents (ISO 4217 minor unit 0) among the common ones. */
const NO_CENTS = new Set(['JPY', 'KRW', 'CLP', 'ISK', 'HUF', 'TWD', 'VND', 'XAF', 'XOF', 'COP', 'PYG', 'UGX']);
export const currencyDigits = (currency: string | null | undefined) => (currency && NO_CENTS.has(currency) ? 0 : 2);

/**
 * A price as typed ("129", "129.00", "$129,99", "1 299,50 €") in the currency's smallest unit.
 * Null when empty; 'invalid' when it isn't a price.
 */
export function parsePrice(text: string, currency: string | null): number | null | 'invalid' {
  const raw = text.replace(/[^\d.,]/g, '');
  if (!text.trim()) return null;
  if (!/\d/.test(raw)) return 'invalid';
  // The last separator followed by 1–2 digits is the decimal one; others group thousands.
  const m = /^(.*?)[.,](\d{1,2})$/.exec(raw);
  const whole = (m?.[1] ?? raw).replace(/[.,]/g, '');
  const frac = (m?.[2] ?? '').padEnd(2, '0');
  if (!/^\d*$/.test(whole) || whole.length > 9) return 'invalid';
  const digits = currencyDigits(currency);
  const cents = Number(whole || '0') * 100 + Number(frac);
  return digits === 0 ? Math.round(cents / 100) : cents;
}

/** "$129" / "129,00 €" in the reader's language. */
export function formatPrice(cents: number, currency: string, locale?: string): string {
  const digits = currencyDigits(currency);
  const value = digits === 0 ? cents : cents / 100;
  try {
    return new Intl.NumberFormat(locale, { style: 'currency', currency, minimumFractionDigits: digits === 0 || value % 1 === 0 ? 0 : 2, maximumFractionDigits: digits }).format(value);
  } catch {
    return `${value} ${currency}`;
  }
}

// --- What gift-preview finds (FR-004) ---------------------------------------------------------------

export const GIFT_PREVIEW_IMAGES = 8;

export const GiftPreview = z.object({
  name: z.string().max(GIFT_NAME_MAX).nullable(),
  price_cents: z.int().min(0).max(GIFT_PRICE_MAX_CENTS).nullable(),
  currency: Currency.nullable(),
  shop_name: z.string().max(GIFT_SHOP_MAX).nullable(),
  images: z.array(z.url({ protocol: /^https$/ })).max(GIFT_PREVIEW_IMAGES),
});
export type GiftPreview = z.infer<typeof GiftPreview>;

/** Why gift-preview found nothing usable (`gift_preview_failed`). */
export const GiftPreviewFailure = z.enum(['timeout', 'blocked', 'no_data']);
export type GiftPreviewFailure = z.infer<typeof GiftPreviewFailure>;

// --- The guest page (spec 108) --------------------------------------------------------------------

/**
 * FR-003: which button a gift gets on the guest page. 1: "I’m getting this", then the shop;
 * 2: "Buy or chip in"; 3: "Chip in" only; 4: "I’m getting this" marks it at once.
 * `chipIn` is the list's setting with a way to chip in (`chipInEffective`) and the gift's own.
 */
export type GiftCase = 1 | 2 | 3 | 4;
export function giftCase(chipIn: boolean, hasShop: boolean): GiftCase {
  if (chipIn) return hasShop ? 2 : 3;
  return hasShop ? 1 : 4;
}

/** Which amount pill the guest picked (`gift_chip_in_sent`'s `share`). */
export const ChipInShare = z.enum(['25', '50', 'full', 'other']);
export type ChipInShare = z.infer<typeof ChipInShare>;

/** One currency unit in the smallest unit: 100 cents, or 1 for a currency without cents. */
const unitCents = (currency: string | null | undefined) => 10 ** currencyDigits(currency);

/**
 * FR-005: the amount pills for a gift. 25% and 50% of the price in whole units (as drawn: "$32"
 * for 25% of $129), then Full (nothing chipped in yet) or All that's left. Every amount is capped
 * at what's left, and a pill worth no more than what's left before it isn't offered twice. A gift
 * with no price has no pills (only Other, in money).
 */
export function chipInChoices(priceCents: number | null, raisedCents: number, currency: string | null): { share: ChipInShare; cents: number }[] {
  if (priceCents === null || priceCents <= 0) return [];
  const left = Math.max(0, priceCents - raisedCents);
  if (left === 0) return [];
  const unit = unitCents(currency);
  const part = (pct: number) => Math.max(unit, Math.round((priceCents * pct) / 100 / unit) * unit);
  const parts = ([['25', 25], ['50', 50]] as const).map(([share, pct]) => ({ share, cents: part(pct) })).filter((p) => p.cents < left);
  return [...parts, { share: 'full', cents: left }];
}

/**
 * FR-005 "Other": what the guest typed, in money ($) or as a percent of the price (%, in whole
 * units), capped at what's left. Null when it isn't an amount.
 */
export function chipInOther(text: string, unit: 'money' | 'percent', priceCents: number | null, raisedCents: number, currency: string | null): number | null {
  let cents: number | null;
  if (unit === 'percent') {
    const pct = Number(text.replace(',', '.').replace(/[^\d.]/g, ''));
    if (priceCents === null || !text.trim() || !Number.isFinite(pct) || pct <= 0) return null;
    const u = unitCents(currency);
    cents = Math.max(u, Math.round((priceCents * pct) / 100 / u) * u);
  } else {
    const parsed = parsePrice(text, currency);
    cents = typeof parsed === 'number' && parsed > 0 ? parsed : null;
  }
  if (cents === null) return null;
  return priceCents === null ? Math.min(cents, GIFT_PRICE_MAX_CENTS) : Math.min(cents, Math.max(0, priceCents - raisedCents)) || null;
}

/** Limits of what a guest types at the Tell step (FR-006), as the database checks them. */
export const GUEST_NAME_MAX = 60;
export const GUEST_CONTACT_MAX = 120;
export const GUEST_TRACKING_MAX = 300;
export const GUEST_MESSAGE_MAX = 500;

/**
 * A link to a photo on a shared page, relative to Supabase's URL: signed by Storage, or, for a list that is
 * or was public (spec 115), one that shows nothing of where the photo is.
 */
export const SharedPhoto = z.string().regex(/^(\/storage\/v1\/object\/sign\/\S+|\/functions\/v1\/list-sources\?photo=[A-Za-z0-9_-]+)$/);

/** A gift as the guest page shows it (FR-002): what's public about it, and where it stands. */
export const SharedGift = z.object({
  id: z.uuid(),
  name: z.string().max(GIFT_NAME_MAX),
  price_cents: z.int().min(0).max(GIFT_PRICE_MAX_CENTS).nullable(),
  currency: Currency.nullable(),
  /** https only (`shopUrl`), checked by the endpoint. */
  shop_url: z.string().max(GIFT_URL_MAX).regex(/^https:\/\/\S+$/).nullable(),
  shop_name: z.string().max(GIFT_SHOP_MAX).nullable(),
  photo: SharedPhoto.nullable(),
  note: z.string().max(GIFT_NOTE_MAX),
  most_wanted: z.boolean(),
  /** Spec 113: a page newer than the endpoint gets none. */
  tags: GiftTags.default([]),
  case: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  taken: z.boolean(),
  /** Someone has it for the hour they're buying it or chipping in, not for good. */
  held: z.boolean(),
  /** The first name of who's getting it, only with Surprise mode off and a name given. */
  taken_by: z.string().max(GUEST_NAME_MAX).nullable(),
  /** This guest's own claim: buying it (held, then ordered), or holding it to chip in. */
  mine: z.enum(['held', 'ordered', 'chipping']).nullable(),
  raised_cents: z.int().min(0),
  chip_in_count: z.int().min(0),
});
export type SharedGift = z.infer<typeof SharedGift>;

/**
 * FR-002: a shared gift list for its guest page. The ways to chip in are only those that check
 * out (`giftListSettings`), so the page builds links with `chipInLink` from known-good values.
 * `delivery` comes only to a guest who's buying a gift on it (FR-004).
 */
export const SharedGiftListResponse = z.object({
  type: z.literal('gift'),
  name: z.string().max(80),
  shared_by: z.array(z.string()).max(4),
  can_edit: z.boolean(),
  /** Spec 117 (`LinkAccess`): `edit` on a plain wish list, whose items the guest can change. */
  access: z.enum(['look', 'tick', 'edit']).default('look'),
  duration: z.enum(['1h', 'today', 'week', 'none']),
  expires_at: z.string().nullable(),
  event_date: Day.nullable(),
  layout: GiftLayout,
  surprise: z.boolean(),
  /** Spec 113: off, a plain wish list: guests look, open links and filter. */
  gift_mode: z.boolean().default(true),
  /** The family closed it: guests only look. */
  closed: z.boolean(),
  ways: z.array(ChipInWay).max(GIFT_WAYS_MAX),
  delivery: GiftDelivery.nullable(),
  gifts: z.array(SharedGift),
});
export type SharedGiftListResponse = z.infer<typeof SharedGiftListResponse>;

/** A guest's write on a gift (FR-004–FR-006, FR-008), as the page sends it. */
export const GiftGuestWrite = z.discriminatedUnion('op', [
  z.strictObject({ op: z.literal('claim'), gift: z.uuid() }),
  z.strictObject({ op: z.literal('confirm'), gift: z.uuid() }),
  z.strictObject({ op: z.literal('release'), gift: z.uuid() }),
  z.strictObject({ op: z.literal('chip_hold'), gift: z.uuid() }),
  z.strictObject({ op: z.literal('chip_in'), gift: z.uuid(), amount_cents: z.int().min(1).max(GIFT_PRICE_MAX_CENTS), currency: Currency, app: ChipInApp, share: ChipInShare }),
  z.strictObject({
    op: z.literal('tell'),
    gift: z.uuid(),
    chip_in: z.uuid().nullable(),
    name: z.string().trim().max(GUEST_NAME_MAX),
    contact: z.string().trim().max(GUEST_CONTACT_MAX),
    tracking: z.string().trim().max(GUEST_TRACKING_MAX),
    message: z.string().trim().max(GUEST_MESSAGE_MAX),
  }),
]);
export type GiftGuestWrite = z.infer<typeof GiftGuestWrite>;
