// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initContactForm } from '../src/scripts/contact';
import { must, renderedPage } from './helpers';

// Spec 090 US3: the contact form's states (design/ui/web-site.md § 1), with a fake endpoint.
const URL = 'http://127.0.0.1:54321/functions/v1/contact';
const $ = <T extends Element>(s: string) => must(document.querySelector<T>(s), s);

async function setup(answer: () => Promise<Response>) {
  const html = renderedPage('contact.html');
  document.body.innerHTML = must(/<body[^>]*>([\s\S]*)<\/body>/.exec(html)?.[1], 'body');
  let release: () => void = () => {};
  const gate = new Promise<void>((r) => (release = r));
  const fetch = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => {
    await gate;
    return answer();
  });
  const send = vi.fn((_url: string, _body: string) => {});
  initContactForm(document, { fetch: fetch as unknown as typeof globalThis.fetch, send });
  return { fetch, send, release };
}
const fill = (email: string, message: string, topic = 'not_working') => {
  $<HTMLInputElement>('#c-name').value = 'Eva';
  $<HTMLInputElement>('#c-email').value = email;
  $<HTMLSelectElement>('#c-topic').value = topic;
  $<HTMLTextAreaElement>('#c-msg').value = message;
};
const submit = () => $<HTMLFormElement>('#contact-form').requestSubmit();

beforeEach(() => {
  window.__COCON_SITE__ = { contactUrl: URL, posthogKey: 'phc_test', posthogHost: 'https://eu.i.posthog.com' };
});
afterEach(() => {
  delete window.__COCON_SITE__;
});

describe('contact form', () => {
  it('shows the form once the script runs', async () => {
    await setup(async () => new Response('{"ok":true}'));
    expect($<HTMLFormElement>('#contact-form').hidden).toBe(false);
  });

  it('a missing email and message: says what to add, sends nothing', async () => {
    const { fetch } = await setup(async () => new Response('{"ok":true}'));
    fill('', '  ');
    submit();
    expect($('#c-email-error').textContent).toBe('Add your email so we can reply.');
    expect($('#c-msg-error').textContent).toBe('Write a short message first.');
    expect($('#c-email').getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe($('#c-email'));
    expect(fetch).not.toHaveBeenCalled();
    fill('eva@', 'Hello');
    submit();
    expect($('#c-email-error').textContent).toBe('That email doesn’t look right. Check it and try again.');
    expect($<HTMLElement>('#c-msg-error').hidden).toBe(true);
  });

  it('sends: "Sending…", then the thanks replace the form, and site_contact_sent with the topic only', async () => {
    const { fetch, send, release } = await setup(async () => new Response('{"ok":true}'));
    fill('eva@example.com', 'The calendar is empty.');
    submit();
    const button = $<HTMLButtonElement>('#contact-form button[type="submit"]');
    expect(button.textContent).toBe('Sending…');
    expect(button.disabled).toBe(true);
    const [url, init] = must(fetch.mock.calls[0], 'fetch call');
    expect(url).toBe(URL);
    expect(JSON.parse(String(init?.body))).toEqual({ name: 'Eva', email: 'eva@example.com', topic: 'not_working', message: 'The calendar is empty.', website: '' });
    release();
    await vi.waitFor(() => expect($<HTMLFormElement>('#contact-form').hidden).toBe(true));
    const done = $<HTMLElement>('[data-contact-done]');
    expect(done.hidden).toBe(false);
    expect(done.textContent?.trim()).toBe("Thanks! We'll get back to you within two working days.");
    expect(document.activeElement).toBe(done);
    expect(send).toHaveBeenCalledTimes(1);
    const body = JSON.parse(String(send.mock.calls[0]?.[1])) as { event: string; properties: Record<string, unknown> };
    expect(body.event).toBe('site_contact_sent');
    expect(body.properties).toEqual({ topic: 'not_working', $process_person_profile: false });
    expect(JSON.stringify(body)).not.toContain('eva@example.com');
  });

  it.each([
    ['refused or limited', async () => new Response('{"error":"limited"}', { status: 429 })],
    ['offline', async () => Promise.reject(new TypeError('Failed to fetch'))],
  ])('%s: the warn callout, the form kept, the button back', async (_, answer) => {
    const { send, release } = await setup(answer);
    fill('eva@example.com', 'Hello');
    submit();
    release();
    const failed = $<HTMLElement>('[data-contact-failed]');
    await vi.waitFor(() => expect(failed.hidden).toBe(false));
    expect(failed.textContent).toBe("Your message didn't send. Try again, or email hello@ourcocon.com.");
    expect($<HTMLFormElement>('#contact-form').hidden).toBe(false);
    expect($<HTMLButtonElement>('#contact-form button[type="submit"]').textContent).toBe('Send message');
    expect(send).not.toHaveBeenCalled();
  });

  it('the honeypot is out of sight and out of the tab order', async () => {
    await setup(async () => new Response('{"ok":true}'));
    expect($('.hp').getAttribute('aria-hidden')).toBe('true');
    expect($('#c-website').getAttribute('tabindex')).toBe('-1');
  });
});
