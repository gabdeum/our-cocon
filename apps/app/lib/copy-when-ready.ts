import { Platform } from 'react-native';

type Write = (items: ClipboardItem[]) => Promise<void>;

/**
 * Copies a text that may still be on its way: a share link made by the tap on Copy link (spec 115).
 * Safari only allows a copy inside the tap itself, so there the clipboard is given the promise.
 */
export async function copyWhenReady(text: string | Promise<string>, copy: (text: string) => Promise<unknown>): Promise<void> {
  if (typeof text === 'string') {
    await copy(text);
    return;
  }
  const write = Platform.OS === 'web' && typeof ClipboardItem !== 'undefined' ? (navigator.clipboard as { write?: Write } | undefined)?.write : undefined;
  if (write) {
    const blob = text.then((t) => new Blob([t], { type: 'text/plain' }));
    // Refused before it's read: the text's own failure is thrown below.
    blob.catch(() => undefined);
    try {
      await write.call(navigator.clipboard, [new ClipboardItem({ 'text/plain': blob })]);
      return;
    } catch {
      // A browser that takes no promise: once it's there, the usual way.
    }
  }
  await copy(await text);
}
