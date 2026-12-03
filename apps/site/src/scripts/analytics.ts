import type { AnonymousEventName, EventProps } from '@cocon/schemas/analytics';
import { siteConfig } from './config';

// Spec 090 FR-009: PostHog without cookies. No posthog-js: one POST per event to the capture API,
// with an id that lives only in this page's memory (a new one on every page load), no person
// profile and nothing stored on the device, so the site needs no cookie banner. The events and
// their props are typed by packages/schemas/analytics.ts (only the anonymous ones).

export type SiteEvent = Extract<AnonymousEventName, `site_${string}`>;
export type Send = (url: string, body: string) => void;

const pageId = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : String(Math.random()).slice(2);

const beacon: Send = (url, body) => {
  void fetch(url, { method: 'POST', body, keepalive: true, headers: { 'Content-Type': 'application/json' } }).catch(() => {});
};

export function track<E extends SiteEvent>(event: E, props: EventProps<E>, send: Send = beacon, win: Window = window): void {
  const { posthogKey, posthogHost } = siteConfig(win);
  if (!posthogKey || !posthogHost) return;
  send(
    `${posthogHost.replace(/\/$/, '')}/i/v0/e/`,
    JSON.stringify({
      api_key: posthogKey,
      event,
      distinct_id: pageId,
      properties: { ...props, $process_person_profile: false },
    }),
  );
}

/** The page a click came from: `<body data-page="…">`, set by the build. */
export const currentPage = (doc: Document = document) => doc.body.dataset.page as EventProps<'site_cta_clicked'>['page'];
