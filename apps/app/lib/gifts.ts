import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { randomUUID } from 'expo-crypto';
import { formatPrice, GiftPreview, GiftPreviewFailure, type GiftPreview as Preview, type GiftPreviewFailure as Failure } from '@cocon/schemas';
import type { StoredGift } from '@cocon/data';
import { getLanguage } from '../strings';
import { readDevice, regionOf } from './device-defaults';
import { base64Bytes, MAX_PHOTO_PX, removePhotos, uploadPhoto, useRecipePhotoUrls, type PhotoUrls } from './recipe-photo';
import type { Client } from './supabase';

// Spec 107: gift lists in the app. Query keys start with `gifts`, so a live change to a gift (the
// `gifts` table, lib/sync.tsx) refetches the list page, the Lists tab's counts and its search.

export const giftsKey = (familyId: string, listId: string) => ['gifts', familyId, 'list', listId] as const;
export const giftNamesKey = (familyId: string) => ['gifts', familyId, 'names'] as const;
/** Spec 108: a list's claims and chip-ins (live through `gift_claims` / `gift_chip_ins`, lib/sync.tsx). */
export const giftActivityKey = (familyId: string, listId: string) => ['gifts', familyId, 'activity', listId] as const;

/** FR-005: private, like recipe photos; shown through short-lived signed links. */
export const GIFT_PHOTO_BUCKET = 'gift-photos';

/** `<family>/<list>/<file>.jpg`: storage RLS lets only the family (or an Only me list's maker) touch it. */
export const newGiftPhotoPath = (familyId: string, listId: string, file: string = randomUUID()) => `${familyId}/${listId}/${file}.jpg`;

type Storage = Pick<Client, 'storage'>;
export type Functions = Pick<Client, 'functions'>;

export const uploadGiftPhoto = (client: Storage, path: string, bytes: Uint8Array) => uploadPhoto(client, path, bytes, GIFT_PHOTO_BUCKET);
export const removeGiftPhotos = (client: Storage, paths: readonly (string | null | undefined)[]) => removePhotos(client, paths, GIFT_PHOTO_BUCKET);
export const useGiftPhotoUrls = (client: Storage & Partial<Functions>, familyId: string | null, paths: readonly (string | null | undefined)[]): PhotoUrls =>
  useRecipePhotoUrls(client, familyId, paths, GIFT_PHOTO_BUCKET);

/** The euro's regions, and the other common ones (ISO 3166 → ISO 4217). */
const EURO = ['AT', 'BE', 'CY', 'DE', 'EE', 'ES', 'FI', 'FR', 'GR', 'HR', 'IE', 'IT', 'LT', 'LU', 'LV', 'MT', 'NL', 'PT', 'SI', 'SK', 'MC', 'AD', 'SM', 'VA', 'ME', 'XK'];
const CURRENCIES: Record<string, string> = {
  ...Object.fromEntries(EURO.map((r) => [r, 'EUR'])),
  US: 'USD', GB: 'GBP', CA: 'CAD', AU: 'AUD', NZ: 'NZD', CH: 'CHF', LI: 'CHF', JP: 'JPY', MX: 'MXN', BR: 'BRL', AR: 'ARS', CL: 'CLP', CO: 'COP',
  PE: 'PEN', UY: 'UYU', SE: 'SEK', NO: 'NOK', DK: 'DKK', PL: 'PLN', CZ: 'CZK', HU: 'HUF', RO: 'RON', IN: 'INR', ZA: 'ZAR', SG: 'SGD', HK: 'HKD', KR: 'KRW',
  CN: 'CNY', IL: 'ILS', AE: 'AED', MA: 'MAD', TR: 'TRY',
};

/** The device's currency ("EUR") from its region, for a price the shop didn't give one for (Decisions). */
export function deviceCurrency(): string {
  const region = regionOf(readDevice().locale);
  return (region && CURRENCIES[region]) ?? 'USD';
}

/** The currencies a gift's price can be in (2026-12-18): the device's first, then the most common, then the rest A to Z. */
export function giftCurrencies(): string[] {
  const common = ['USD', 'EUR', 'GBP', 'CAD'];
  const rest = [...new Set(Object.values(CURRENCIES))].filter((c) => !common.includes(c)).sort();
  return [...new Set([deviceCurrency(), ...common, ...rest])];
}

/** "Euro", in the app's language, where the device knows currency names; null where it doesn't. */
export function currencyName(code: string): string | null {
  try {
    const names = new Intl.DisplayNames([getLanguage()], { type: 'currency' });
    const name = names.of(code);
    return name && name !== code ? name : null;
  } catch {
    return null;
  }
}

/** "$129" in the app's language; null without a price. */
export function giftPrice(gift: Pick<StoredGift, 'price_cents' | 'currency'>): string | null {
  if (gift.price_cents === null) return null;
  return formatPrice(gift.price_cents, gift.currency ?? deviceCurrency(), getLanguage());
}

/** FR-003: most wanted first, then in the order they were added. */
export function sortGifts<T extends Pick<StoredGift, 'most_wanted' | 'position'>>(gifts: readonly T[]): T[] {
  return [...gifts].sort((a, b) => Number(b.most_wanted) - Number(a.most_wanted) || a.position - b.position);
}

/** What `gift-preview` answered: the page's fields, or why nothing came back (`gift_preview_failed`). */
export type PreviewResult = { ok: true; preview: Preview; /** The page couldn't be read: only the name in its address. */ unread?: Failure } | { ok: false; reason: Failure };

/** FR-004: reads the shop's page through our server (never from the device: FR-010). */
export async function fetchGiftPreview(client: Functions, url: string): Promise<PreviewResult> {
  try {
    const { data, error } = await client.functions.invoke('gift-preview', { body: { op: 'preview', url } });
    // No answer at all (offline, the request cut off) reads as a timeout; an answer that isn't ok
    // (the hourly limit, a refused call) as blocked.
    if (error) return { ok: false, reason: (error as { name?: string }).name === 'FunctionsHttpError' ? 'blocked' : 'timeout' };
    if (!data || typeof data !== 'object') return { ok: false, reason: 'no_data' };
    const answer = data as { status?: unknown; preview?: unknown; reason?: unknown; unread?: unknown };
    if (answer.status === 'ok') {
      const preview = GiftPreview.safeParse(answer.preview);
      if (!preview.success) return { ok: false, reason: 'no_data' };
      const unread = GiftPreviewFailure.safeParse(answer.unread);
      return { ok: true, preview: preview.data, ...(unread.success ? { unread: unread.data } : {}) };
    }
    return { ok: false, reason: GiftPreviewFailure.catch('no_data').parse(answer.reason) };
  } catch {
    return { ok: false, reason: 'timeout' };
  }
}

/** Another site's picture, read through our server (a browser can't), as a data address; null when it can't be had. */
export async function fetchedPhoto(client: Functions, url: string): Promise<string | null> {
  const { data, error } = await client.functions.invoke('gift-preview', { body: { op: 'photo', url } });
  const answer = (error ? null : data) as { status?: unknown; type?: unknown; data?: unknown } | null;
  if (answer?.status !== 'ok' || typeof answer.type !== 'string' || typeof answer.data !== 'string') return null;
  return `data:${answer.type};base64,${answer.data}`;
}

/**
 * FR-005: the picked shop photo, resized like recipe photos (2000 px at most, JPEG) and ready to
 * store. The bytes come through our server: a browser can't read another site's image. Null when
 * it can't be had; the gift then saves without a photo.
 */
export async function prepareShopPhoto(client: Functions, url: string): Promise<Uint8Array | null> {
  try {
    const source = await fetchedPhoto(client, url);
    if (!source) return null;
    const loaded = await ImageManipulator.manipulate(source).renderAsync();
    const scale = Math.min(1, MAX_PHOTO_PX / Math.max(loaded.width, loaded.height));
    const context = ImageManipulator.manipulate(source);
    if (scale < 1) context.resize({ width: Math.round(loaded.width * scale) });
    const saved = await (await context.renderAsync()).saveAsync({ compress: 0.85, format: SaveFormat.JPEG, base64: true });
    return saved.base64 ? base64Bytes(saved.base64) : null;
  } catch {
    return null;
  }
}
