// Spec 073: the notes parser lives in @cocon/schemas (shared with the calendar feed, spec 098);
// what only the app does (opening links, their scheme for analytics) stays here.
export { noteFormats, notesToPlainText, parseNotes, readNotes, safeUrl, type NoteFormats } from '@cocon/schemas/notes-markdown';

export type NoteLinkScheme = 'http' | 'https' | 'mailto';

/** For `note_link_opened`: the scheme only, never the address. */
export function linkScheme(url: string): NoteLinkScheme {
  const s = url.slice(0, url.indexOf(':')).toLowerCase();
  return s === 'http' || s === 'mailto' ? s : 'https';
}

/** Opens a note's link in the system browser; if it can't, the caller's toast says so (FR-004). */
export async function openNoteLink(url: string, on: { openUrl: (url: string) => unknown; failed: () => void }): Promise<void> {
  try {
    await on.openUrl(url);
  } catch {
    on.failed();
  }
}
