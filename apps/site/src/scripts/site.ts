import type { EventProps } from '@cocon/schemas/analytics';
import { currentPage, track, type Send } from './analytics';

type Cta = EventProps<'site_cta_clicked'>['cta'];

/** Spec 090 Tracking: `site_cta_clicked` for the main buttons, marked `data-cta` by the pages. */
export function initCtaTracking(doc: Document = document, send?: Send): void {
  doc.addEventListener('click', (e) => {
    const link = (e.target as Element | null)?.closest?.('[data-cta]');
    if (!(link instanceof HTMLElement)) return;
    track('site_cta_clicked', { cta: link.dataset.cta as Cta, page: currentPage(doc) }, send, doc.defaultView ?? window);
  });
}

export const COPIED_FOR_MS = 2000;

/** Support's Copy button next to the connection address: "Copy" → "Copied ✓" for 2 s (UI doc § 1). */
export function initCopyButtons(doc: Document = document): void {
  const clipboard = doc.defaultView?.navigator.clipboard;
  if (!clipboard) return; // No clipboard (old browser, no HTTPS): the address stays to select by hand.
  for (const button of doc.querySelectorAll<HTMLButtonElement>('button[data-copy]')) {
    const status = button.parentElement?.querySelector<HTMLElement>('[data-copy-status]');
    let timer: ReturnType<typeof setTimeout> | undefined;
    button.hidden = false;
    button.addEventListener('click', () => {
      clipboard.writeText(button.dataset.copy ?? '').then(
        () => {
          button.textContent = 'Copied ✓';
          if (status) status.textContent = 'Copied';
          clearTimeout(timer);
          timer = setTimeout(() => {
            button.textContent = 'Copy';
            if (status) status.textContent = '';
          }, COPIED_FOR_MS);
        },
        () => {},
      );
    });
  }
}
