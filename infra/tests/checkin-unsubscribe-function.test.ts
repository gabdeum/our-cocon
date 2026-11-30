import { describe, expect, it, vi } from 'vitest';
import { handle, pageLanguage, WORDS, type Deps } from '../../supabase/functions/checkin-unsubscribe/handler';

// Spec 083 FR-003: the check-in email's one-click unsubscribe (supabase/functions/checkin-unsubscribe),
// with a fake database.
// A made-up recipient's unsubscribe id (a uuid), not a secret.
const recipientId = '0f8fad5b-d9cb-469f-a165-70867728950e';
const deps = (setting: string | null = 'automatic'): Deps & { unsubscribe: ReturnType<typeof vi.fn> } => ({ unsubscribe: vi.fn(async () => setting) });
const req = (query: string, init: RequestInit = {}) => new Request(`http://kong:8000/functions/v1/checkin-unsubscribe${query}`, init);

describe('checkin-unsubscribe endpoint', () => {
  it('GET (the footer link, or a mail scanner) changes nothing: it shows the button', async () => {
    const d = deps();
    const res = await handle(req(`?t=${recipientId}`, { headers: { 'accept-language': 'fr-FR' } }), d);
    expect(d.unsubscribe).not.toHaveBeenCalled();
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain(WORDS.fr.ask);
    expect(html).toContain(`<form method="post" action="?t=${recipientId}"`);
    expect(html).toContain(WORDS.fr.button);
  });

  it('the button stops check-in emails and says the reminder stays, in the member\'s language', async () => {
    const d = deps('es');
    const res = await handle(req(`?t=${recipientId}`, { method: 'POST', headers: { accept: 'text/html' } }), d);
    expect(d.unsubscribe).toHaveBeenCalledWith(recipientId);
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain(WORDS.es.done);
    expect(html).toContain(WORDS.es.stays);
  });

  it('POST: the mail app\'s one-click unsubscribe (RFC 8058)', async () => {
    const d = deps();
    const res = await handle(req(`?t=${recipientId}`, { method: 'POST', body: 'List-Unsubscribe=One-Click' }), d);
    expect(res.status).toBe(200);
    expect(d.unsubscribe).toHaveBeenCalledOnce();
  });

  it('a token that isn\'t one never reaches the database; an unknown one says the link no longer works', async () => {
    const d = deps(null);
    const bad = await handle(req('?t=nope', { headers: { 'accept-language': 'es-ES,es;q=0.9' } }), d);
    expect(d.unsubscribe).not.toHaveBeenCalled();
    expect(bad.status).toBe(404);
    expect(await bad.text()).toContain(WORDS.es.broken);
    expect((await handle(req(`?t=${recipientId}`, { method: 'POST' }), d)).status).toBe(404);
    expect(await (await handle(req(`?t=${recipientId}`, { method: 'POST', headers: { accept: 'text/html' } }), d)).text()).toContain(WORDS.en.broken);
  });

  it('refuses other methods', async () => {
    expect((await handle(req(`?t=${recipientId}`, { method: 'DELETE' }), deps())).status).toBe(405);
  });

  it('page language: the member\'s setting, else the browser, else English', () => {
    expect(pageLanguage('es', 'fr-FR')).toBe('es');
    expect(pageLanguage('automatic', 'de-DE, fr;q=0.8')).toBe('fr');
    expect(pageLanguage('automatic', null)).toBe('en');
  });
});
