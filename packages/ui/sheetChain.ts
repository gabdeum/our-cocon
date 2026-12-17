/**
 * One sheet opening another (BottomSheet README › Sheet to sheet): the sheet doesn't close and a new
 * one rise; it stays on screen, its content changes and its height glides to the new content's. The
 * new sheet has a back button before its title that comes back the same way.
 *
 * Sheets live in separate Modals (often on separate routes), so the hand-over goes through here:
 * `openSheetFrom` (or `handOffSheet`) just before closing one sheet and opening the next.
 */

/** How long a hand-over waits for the next sheet to open: a route's sheet may wait on its data. */
const WINDOW_MS = 1500;

let lastHeight = 0;
let handing: { height: number; at: number } | null = null;
let back: (SheetBack & { at: number }) | null = null;

export interface SheetBack {
  /** Opens the sheet this one came from again. */
  reopen: () => void;
  /** The back button's screen-reader name ("Back"). */
  label: string;
  /**
   * Both sheets are views of one state (the grocery item's menu and its Move to…): `reopen` alone
   * switches back, without closing the second sheet first (its close would end the whole menu).
   */
  inPlace?: boolean;
}

const fresh = (at: number) => Date.now() - at < WINDOW_MS;

/** The bottom sheet on screen tells its height as it lays out. */
export function noteSheetHeight(height: number): void {
  lastHeight = height;
}

/** The sheet closing now hands over to the next one to open: no fade out, no slide in. */
export function handOffSheet(): void {
  handing = { height: lastHeight, at: Date.now() };
}

/**
 * Before closing a sheet to open another from it: hands over, and the next sheet gets a back button
 * that reopens this one (`reopen`), handing back the same way.
 */
export function openSheetFrom(from: SheetBack): void {
  handOffSheet();
  back = { ...from, at: Date.now() };
}

/** The height of the sheet being handed over from, while a hand-over is on. */
export function handoffHeight(): number | null {
  return handing && fresh(handing.at) ? handing.height : null;
}

/** The hand-over is done: the new sheet has taken its place. */
export function endHandoff(): void {
  handing = null;
}

/** The way back for the sheet opening now, if it was opened from another (read while rendering). */
export function pendingSheetBack(): SheetBack | null {
  return back && fresh(back.at) ? back : null;
}

/** The sheet that opened has taken its way back: no other sheet gets it. */
export function takeSheetBack(taken: SheetBack): void {
  if (back === taken) back = null;
}
