import { useEffect, useRef } from 'react';

/**
 * Every BottomSheet and Dialog open now, by how to close it. `dismissOverlays` closes them all: for
 * a screen that opens over everything (spec 095: the paywall after a refused save), which would
 * otherwise sit behind the sheet the save came from.
 */
const open = new Set<() => void>();

/** Registers `close` while `visible`; the latest `close` is the one called. */
export function useDismissible(visible: boolean, close: () => void): void {
  const latest = useRef(close);
  useEffect(() => {
    latest.current = close;
  });
  useEffect(() => {
    if (!visible) return;
    const entry = () => latest.current();
    open.add(entry);
    return () => void open.delete(entry);
  }, [visible]);
}

/** Closes every open sheet and dialog, unsaved changes or not. */
export function dismissOverlays(): void {
  for (const close of [...open]) close();
}
