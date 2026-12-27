import * as Clipboard from 'expo-clipboard';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { Platform } from 'react-native';
import { fetchedPhoto, type Functions } from './gifts';
import type { PickedPhoto } from './recipe-photo';

// Spec 113 FR-009: a copied picture instead of a saved one, ready for the same crop as a picked photo.

/** The picture as the crop needs it: a file with its size in pixels, turned the right way up. */
async function readable(uri: string): Promise<PickedPhoto> {
  const image = await ImageManipulator.manipulate(uri).renderAsync();
  const saved = await image.saveAsync({ compress: 0.95, format: SaveFormat.JPEG });
  return { uri: saved.uri, width: saved.width, height: saved.height };
}

/** 'unreadable': a picture was copied, but its bytes can't be had (the site refuses them, say). 'blocked': the phone refuses pasting. */
export type Copied = PickedPhoto | 'unreadable' | 'blocked' | null;

/** The clipboard's picture; null when it holds none. Rejects when the browser wasn't allowed to read it. */
export async function pastePhoto(client: Functions): Promise<Copied> {
  if (Platform.OS === 'web') return pasteOnWeb(client);
  // Its `size` is in points on iOS, not pixels, so the size is read from the picture itself.
  const image = await Clipboard.getImageAsync({ format: 'jpeg', jpegQuality: 0.95 }).catch(() => null);
  if (image) return readable(image.data).catch(() => 'unreadable' as const);
  // iOS answers "no picture" at once, without asking to paste, for the types it doesn't take as one
  // (WebP, say). Safari copies the picture's address too. Asking what's there never prompts.
  const [hasImage, hasUrl] = await Promise.all([Clipboard.hasImageAsync().catch(() => false), Clipboard.hasUrlAsync().catch(() => false)]);
  const text = hasUrl ? await Clipboard.getUrlAsync().catch(() => null) : hasImage ? null : await Clipboard.getStringAsync().catch(() => null);
  if (!text && (hasImage || hasUrl)) return 'blocked';
  return fetchFirst(client, copiedAddresses('text/plain', text ?? ''));
}

/** The first of these addresses that is a picture, fetched through our server; null when there are none. */
async function fetchFirst(client: Functions, addresses: readonly string[]): Promise<Copied> {
  for (const address of addresses) {
    const source = address.startsWith('data:') ? address : await fetchedPhoto(client, address).catch(() => null);
    const photo = source ? await readable(source).catch(() => null) : null;
    if (photo) return photo;
  }
  return addresses.length > 0 ? 'unreadable' : null;
}

/**
 * expo-clipboard's web version sees only PNG and JPEG data. Safari on iPhone can give a page just the
 * address of a picture copied from another site, so that is fetched through our server, as a shop's is.
 */
async function pasteOnWeb(client: Functions): Promise<Copied> {
  const items = await navigator.clipboard.read();
  for (const item of items) {
    const type = item.types.find((t) => t.startsWith('image/'));
    if (type) return (await readableBlob(await item.getType(type)).catch(() => null)) ?? 'unreadable';
  }
  const found: string[] = [];
  for (const type of ['text/html', 'text/uri-list', 'text/plain']) {
    for (const item of items) if (item.types.includes(type)) found.push(...copiedAddresses(type, await (await item.getType(type)).text()));
  }
  // A picture that is a link gives the link too: at most three tries.
  return fetchFirst(client, [...new Set(found)].slice(0, 3));
}

/** Where a copied picture may be: the pictures in copied HTML, or an address on its own. */
export function copiedAddresses(type: string, text: string): string[] {
  const all =
    type === 'text/html'
      ? Array.from(new DOMParser().parseFromString(text, 'text/html').querySelectorAll('img'), (img) => img.getAttribute('src') ?? '')
      : type === 'text/uri-list'
        ? text.split(/\r?\n/)
        : [text];
  return all.map((a) => a.trim()).filter((a) => /^https:\/\/\S+$/i.test(a) || a.startsWith('data:image/'));
}

async function readableBlob(blob: Blob): Promise<PickedPhoto> {
  const url = URL.createObjectURL(blob);
  try {
    return await readable(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** The picture in a paste; null when text came with it (a spreadsheet's cells), which goes in the field. */
export function pastedImage(data: Pick<DataTransfer, 'files' | 'types'> | null): File | null {
  if (!data || data.types.includes('text/plain')) return null;
  return Array.from(data.files).find((file) => file.type.startsWith('image/')) ?? null;
}

/** Ctrl/⌘ + V on the web, anywhere on the page. Nothing to hear on a phone. */
export function onPhotoPasted(use: (photo: PickedPhoto) => void): () => void {
  if (Platform.OS !== 'web') return () => undefined;
  const paste = (event: ClipboardEvent) => {
    const file = pastedImage(event.clipboardData);
    if (!file) return;
    event.preventDefault();
    void readableBlob(file)
      .then(use)
      .catch(() => undefined); // Not a picture the browser can read.
  };
  document.addEventListener('paste', paste);
  return () => document.removeEventListener('paste', paste);
}
