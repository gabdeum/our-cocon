// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { events } from '@cocon/schemas/analytics';
import { COPIED_FOR_MS, initCopyButtons, initCtaTracking } from '../src/scripts/site';
import { must, renderedPage } from './helpers';

// Spec 090 US2 (the Copy button) and Tracking (`site_cta_clicked`), on the built pages.
async function load(file: string) {
  const html = renderedPage(file);
  document.body.innerHTML = must(/<body[^>]*>([\s\S]*)<\/body>/.exec(html)?.[1], 'body');
  document.body.dataset.page = must(/<body data-page="([^"]+)">/.exec(html)?.[1], 'page');
}

beforeEach(() => {
  window.__COCON_SITE__ = { posthogKey: 'phc_test', posthogHost: 'https://eu.i.posthog.com' };
});
afterEach(() => {
  vi.useRealTimers();
  delete window.__COCON_SITE__;
});

describe('Copy the connection address (US2)', () => {
  it('copies https://mcp.ourcocon.com/mcp and reads "Copied ✓" for 2 seconds', async () => {
    await load('support.html');
    const writeText = vi.fn(async (_: string) => {});
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    vi.useFakeTimers();
    initCopyButtons(document);
    const button = must(document.querySelector<HTMLButtonElement>('#connect button[data-copy]'), '#connect button[data-copy]');
    expect(button.hidden).toBe(false);
    expect(button.textContent).toBe('Copy');
    button.click();
    await vi.waitFor(() => expect(button.textContent).toBe('Copied ✓'));
    expect(writeText).toHaveBeenCalledWith('https://mcp.ourcocon.com/mcp');
    expect(must(document.querySelector('[data-copy-status]'), '[data-copy-status]').textContent).toBe('Copied');
    vi.advanceTimersByTime(COPIED_FOR_MS);
    expect(button.textContent).toBe('Copy');
  });

  it('without a clipboard the button stays hidden: the address is there to select', async () => {
    await load('support.html');
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
    initCopyButtons(document);
    expect(must(document.querySelector<HTMLButtonElement>('button[data-copy]'), 'button[data-copy]').hidden).toBe(true);
  });
});

describe('site_cta_clicked', () => {
  const capture = (file: string) =>
    load(file).then(() => {
      const send = vi.fn((_url: string, _body: string) => {});
      initCtaTracking(document, send);
      return send;
    });
  const sent = (send: ReturnType<typeof vi.fn>) => send.mock.calls.map(([, body]) => JSON.parse(String(body)) as { event: string; properties: Record<string, unknown> });

  it.each([
    ['index.html', 'a.nav-cta', 'get_the_app', 'home'],
    ['index.html', '.hero a[data-cta="app_store"]', 'app_store', 'home'],
    ['index.html', '.hero a[data-cta="web"]', 'web', 'home'],
    ['index.html', '#assistants a[data-cta]', 'connect_assistant', 'home'],
    ['support.html', '.pill-olive', 'connect_assistant', 'support'],
    ['privacy.html', 'a.nav-cta', 'get_the_app', 'privacy'],
  ])('%s: %s sends %s from %s', async (file, selector, cta, page) => {
    const send = await capture(file);
    const link = must(document.querySelector<HTMLElement>(selector), selector);
    link.addEventListener('click', (e) => e.preventDefault());
    link.click();
    const [event] = sent(send);
    expect(send.mock.calls[0]?.[0]).toBe('https://eu.i.posthog.com/i/v0/e/');
    expect(event).toMatchObject({ event: 'site_cta_clicked', properties: { cta, page, $process_person_profile: false } });
    const { $process_person_profile: _, ...props } = must(event, 'event').properties;
    expect(events.site_cta_clicked.safeParse(props).success).toBe(true);
  });

  it('every data-cta on every page is a cta the event takes', async () => {
    const { PAGES } = await import('../build/build');
    const allowed = events.site_cta_clicked.shape.cta.options as readonly string[];
    for (const page of PAGES) {
      for (const [, cta] of (renderedPage(page.file)).matchAll(/data-cta="([^"]+)"/g)) expect(allowed).toContain(cta);
    }
  });

  it('the footer\'s plain links aren\'t main buttons: they send nothing', async () => {
    const send = await capture('index.html');
    const link = must(document.querySelector<HTMLElement>('footer a[href="https://app.ourcocon.com"]'), 'footer link');
    link.addEventListener('click', (e) => e.preventDefault());
    link.click();
    expect(send).not.toHaveBeenCalled();
  });

  it('sends nothing without a PostHog key, and stores nothing on the device', async () => {
    window.__COCON_SITE__ = {};
    const send = await capture('index.html');
    must(document.querySelector<HTMLElement>('a.nav-cta'), 'a.nav-cta').click();
    expect(send).not.toHaveBeenCalled();
    expect(document.cookie).toBe('');
    expect(localStorage.length + sessionStorage.length).toBe(0);
  });
});
