// Spec 115 FR-006, NC-27: a link to one stored photo that says nothing of whose it is. The photo's place
// and an hour's limit, encrypted; `list-sources` opens it (GET ?photo=…). Made by `list-sources`, for other
// families, and by `shared-list`, for the page of a list that is or was public (NC-28).
// Kept free of Deno and npm imports so the tests run it.

/** How long a photo's link works. */
export const PHOTO_SECONDS = 60 * 60;
export type Bucket = 'recipe-photos' | 'gift-photos';

const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
function fromBase64url(text: string): Uint8Array<ArrayBuffer> | null {
  try {
    return Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

/** The links' own key, made from the service key: no other secret to set up, and never sent anywhere. */
async function photoKey(serviceKey: string) {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(serviceKey), 'HKDF', false, ['deriveKey']);
  const info = new TextEncoder().encode('cocon list-sources photo links');
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(), info }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

/** A link to one stored photo, for an hour from `now` (in ms). */
export async function sealPhoto(bucket: Bucket, path: string, serviceKey: string, now: number): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const what = new TextEncoder().encode(JSON.stringify({ b: bucket, p: path, e: Math.floor(now / 1000) + PHOTO_SECONDS }));
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await photoKey(serviceKey), what));
  const all = new Uint8Array(iv.length + sealed.length);
  all.set(iv);
  all.set(sealed, iv.length);
  return `/functions/v1/list-sources?photo=${base64url(all)}`;
}

/** Where a link leads and how many seconds it has left; null for one not made here, or ended. */
export async function openPhoto(token: string, serviceKey: string, now: number): Promise<{ bucket: string; path: string; left: number } | null> {
  const all = /^[A-Za-z0-9_-]{40,600}$/.test(token) ? fromBase64url(token) : null;
  if (!all || !serviceKey) return null;
  try {
    const link = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.slice(0, 12) }, await photoKey(serviceKey), all.slice(12)))) as Record<string, unknown> | null;
    const left = Number(link?.e) - Math.floor(now / 1000);
    return left > 0 && typeof link?.b === 'string' && typeof link.p === 'string' ? { bucket: link.b, path: link.p, left } : null;
  } catch {
    return null;
  }
}
