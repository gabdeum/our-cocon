import * as Clipboard from 'expo-clipboard';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { Platform } from 'react-native';
import type { PickedPhoto } from './recipe-photo';

// Spec 113 FR-009: a copied picture instead of a saved one, ready for the same crop as a picked photo.

/** The picture as the crop needs it: a file with its size in pixels, turned the right way up. */
async function readable(uri: string): Promise<PickedPhoto> {
  const image = await ImageManipulator.manipulate(uri).renderAsync();
  const saved = await image.saveAsync({ compress: 0.95, format: SaveFormat.JPEG });
  return { uri: saved.uri, width: saved.width, height: saved.height };
}

/** The clipboard's picture; null when it holds none. Rejects when the browser wasn't allowed to read it. */
export async function pastePhoto(): Promise<PickedPhoto | null> {
  // Its `size` is in points on iOS, not pixels, so the size is read from the picture itself.
  const image = await Clipboard.getImageAsync({ format: 'jpeg', jpegQuality: 0.95 });
  return image ? readable(image.data) : null;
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
    const url = URL.createObjectURL(file);
    void readable(url)
      .then(use)
      .catch(() => undefined) // Not a picture the browser can read.
      .finally(() => URL.revokeObjectURL(url));
  };
  document.addEventListener('paste', paste);
  return () => document.removeEventListener('paste', paste);
}
