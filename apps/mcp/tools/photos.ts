import type { ToolContext } from '../src/tools.js';

// Pictures assistants send by address (spec 023 FR-007, spec 113 FR-008) or a shop's page gives (111).

/** The photo buckets' limit (specs 014, 107). */
const PHOTO_MAX_BYTES = 5 * 1024 * 1024;

export interface FetchedPhoto {
  bytes: Uint8Array;
  type: 'image/jpeg' | 'image/webp';
}

/**
 * The photo gift-preview read, as bytes to store, or null. The app resizes any photo to a JPEG; the
 * server can't, so it keeps only what a bucket takes, checked from the bytes (the site says what it
 * sends) and no bigger than allowed. Gifts take JPEG alone, recipes WebP too.
 */
export function keptPhoto(answer: unknown): FetchedPhoto | null {
  const a = answer as { status?: unknown; type?: unknown; data?: unknown } | null;
  if (a?.status !== 'ok' || typeof a.data !== 'string') return null;
  const bytes = new Uint8Array(Buffer.from(a.data, 'base64'));
  if (bytes.length > PHOTO_MAX_BYTES) return null;
  const text = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (a.type === 'image/jpeg' && bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { bytes, type: a.type };
  if (a.type === 'image/webp' && text(0, 4) === 'RIFF' && text(8, 12) === 'WEBP') return { bytes, type: a.type };
  return null;
}

/** Through our server's checks, as the member: public https addresses only, 30 an hour (gift-preview). */
export async function fetchPhoto(ctx: Pick<ToolContext, 'db'>, url: string): Promise<FetchedPhoto | null> {
  try {
    const { data, error } = await ctx.db.functions.invoke('gift-preview', { body: { op: 'photo', url } });
    return keptPhoto(error ? null : data);
  } catch {
    return null;
  }
}
