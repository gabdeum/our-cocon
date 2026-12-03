import { afterEach, describe, expect, it, vi } from 'vitest';
import { ContactMessage, contactTopics } from '../../packages/schemas/contact';
import { addressKey, CLIENT_IP_HEADER, contactMail, ipKey, handle, MAIL_FROM, MAIL_TO, mailpitSender, resendSender, type Deps, type Mail } from '../../supabase/functions/contact/handler';

// Spec 090 FR-008: the website's contact endpoint (supabase/functions/contact), with fakes.
const SITE = 'https://ourcocon.com';
const form = { name: 'Eva', email: 'Eva@Example.com', topic: 'assistant', message: 'Claude can’t find our Cocon.', website: '' };

function deps(over: Partial<Deps> = {}) {
  const sent: Mail[] = [];
  const d = {
    siteUrl: SITE,
    hashSalt: 'test-salt',
    parse: (body: unknown) => ContactMessage.safeParse(body),
    topics: contactTopics,
    attempt: vi.fn(async (_who: string, _ip: string | null) => true),
    send: vi.fn(async (mail: Mail) => void sent.push(mail)),
    ...over,
  };
  return Object.assign(d, { sent });
}
const post = (body: unknown, headers: Record<string, string> = {}) =>
  new Request('http://kong:8000/functions/v1/contact', {
    method: 'POST',
    headers: { Origin: SITE, 'Content-Type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

afterEach(() => vi.restoreAllMocks());

describe('contact endpoint', () => {
  it('sends the message to hello@ with the sender as reply-to, and says so', async () => {
    const d = deps();
    const res = await handle(post(form), d);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(SITE);
    expect(d.sent).toEqual([
      { subject: 'Contact: Linking my AI assistant', replyTo: 'Eva@Example.com', text: 'From: Eva <Eva@Example.com>\nTopic: Linking my AI assistant\n\nClaude can’t find our Cocon.\n' },
    ]);
  });

  it('counts the address by a salted hash of it, the same whatever its case', async () => {
    const attempt = vi.fn(async (_who: string, _ip: string | null) => true);
    await handle(post(form), deps({ attempt }));
    const who = attempt.mock.calls[0]?.[0];
    expect(who).toMatch(/^[0-9a-f]{64}$/);
    expect(who).toBe(await addressKey(' eva@example.com', 'test-salt'));
    expect(who).not.toBe(await addressKey('eva@example.com', 'another-salt'));
    expect(attempt.mock.calls[0]?.[1]).toBeNull(); // locally there's no IP from Caddy
  });

  it('counts the visitor\'s IP too, hashed, when Caddy passes it (security review)', async () => {
    const attempt = vi.fn(async (_who: string, _ip: string | null) => true);
    await handle(post(form, { [CLIENT_IP_HEADER]: '203.0.113.7' }), deps({ attempt }));
    const ip = attempt.mock.calls[0]?.[1];
    expect(ip).toBe(await ipKey('203.0.113.7', 'test-salt'));
    expect(ip).not.toContain('203.0.113.7');
    expect(ip).not.toBe(await addressKey('203.0.113.7', 'test-salt'));
  });

  it('refuses a body announced over 16 KB before reading it', async () => {
    const d = deps();
    expect((await handle(post(form, { 'Content-Length': '20000' }), d)).status).toBe(413);
    expect(d.attempt).not.toHaveBeenCalled();
  });

  it('answers the preflight only for the website', async () => {
    const ok = await handle(new Request('http://kong/functions/v1/contact', { method: 'OPTIONS', headers: { Origin: SITE } }), deps());
    expect(ok.status).toBe(204);
    expect(ok.headers.get('Access-Control-Allow-Origin')).toBe(SITE);
    expect(ok.headers.get('Access-Control-Allow-Methods')).toBe('POST, OPTIONS');
    const other = await handle(new Request('http://kong/functions/v1/contact', { method: 'OPTIONS', headers: { Origin: 'https://evil.example' } }), deps());
    expect(other.status).toBe(403);
    expect(other.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });

  it('refuses another origin, or none, and sends nothing', async () => {
    for (const origin of ['https://evil.example', 'https://www.ourcocon.com']) {
      const d = deps();
      expect((await handle(post(form, { Origin: origin }), d)).status).toBe(403);
      expect(d.send).not.toHaveBeenCalled();
    }
    const d = deps();
    const bare = new Request('http://kong/functions/v1/contact', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) });
    expect((await handle(bare, d)).status).toBe(403);
    expect(d.attempt).not.toHaveBeenCalled();
  });

  it('a filled honeypot answers as if it sent, and neither counts nor sends', async () => {
    const d = deps();
    const res = await handle(post({ ...form, website: 'https://spam.example' }), d);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(d.attempt).not.toHaveBeenCalled();
    expect(d.send).not.toHaveBeenCalled();
  });

  it('refuses a form the schema refuses, broken JSON, another type, a huge body, and GET', async () => {
    const d = deps();
    expect((await handle(post({ ...form, email: '' }), d)).status).toBe(400);
    expect((await handle(post({ ...form, topic: 'billing' }), d)).status).toBe(400);
    expect((await handle(post('{not json'), d)).status).toBe(400);
    expect((await handle(post(form, { 'Content-Type': 'text/plain' }), d)).status).toBe(415);
    expect((await handle(post({ ...form, message: 'a'.repeat(20_000) }), d)).status).toBe(413);
    expect((await handle(new Request('http://kong/functions/v1/contact', { headers: { Origin: SITE } }), d)).status).toBe(405);
    expect(d.send).not.toHaveBeenCalled();
  });

  it('over the limit: 429, nothing sent', async () => {
    const d = deps({ attempt: vi.fn(async () => false) });
    expect((await handle(post(form), d)).status).toBe(429);
    expect(d.send).not.toHaveBeenCalled();
  });

  it('a failed send answers 502 and logs only the status, never the message or the address', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const d = deps({ send: vi.fn(async () => { throw new Error('Resend answered 503'); }) });
    expect((await handle(post(form), d)).status).toBe(502);
    const logged = JSON.stringify(log.mock.calls);
    expect(logged).toContain('503');
    expect(logged).not.toContain('Claude can’t find');
    expect(logged.toLowerCase()).not.toContain('eva@example.com');
  });

  it('fails closed without its salt, its mailer or its site origin', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect((await handle(post(form), deps({ hashSalt: null }))).status).toBe(500);
    expect((await handle(post(form), deps({ send: null }))).status).toBe(500);
    expect((await handle(post(form), deps({ siteUrl: null }))).status).toBe(500);
  });

  it('keeps a name on one line, and unable to show another address', () => {
    expect(contactMail({ ...form, name: 'Eva\r\nBcc: x@y.z' }, contactTopics).text.split('\n')[0]).toBe('From: Eva Bcc: x@y.z <Eva@Example.com>');
    expect(contactMail({ ...form, name: 'Boss <boss@ourcocon.com>' }, contactTopics).text.split('\n')[0]).toBe('From: Boss boss@ourcocon.com <Eva@Example.com>');
    expect(contactMail({ ...form, name: undefined }, contactTopics).text.split('\n')[0]).toBe('From: Eva@Example.com');
  });
});

describe('contact mailers', () => {
  const mail: Mail = { subject: 'Contact: Something else', text: 'Hi', replyTo: 'eva@example.com' };

  it('Resend: from and to hello@, reply_to the sender', async () => {
    const http = vi.fn(async (_url: string, _init?: RequestInit) => new Response('{}', { status: 200 }));
    await resendSender('re_test', http as unknown as typeof fetch)(mail);
    const [url, init] = http.mock.calls[0] ?? [];
    expect(url).toBe('https://api.resend.com/emails');
    expect(JSON.parse(String(init?.body))).toEqual({ from: MAIL_FROM, to: [MAIL_TO], subject: mail.subject, text: 'Hi', reply_to: 'eva@example.com' });
  });

  it('Resend: a refusal throws with the status only', async () => {
    const http = vi.fn(async () => new Response('{"message":"eva@example.com"}', { status: 422 }));
    await expect(resendSender('re_test', http as unknown as typeof fetch)(mail)).rejects.toThrow(/^Resend answered 422$/);
  });

  it('Mailpit (local): the same email, reply-to set', async () => {
    const http = vi.fn(async (_url: string, _init?: RequestInit) => new Response('{}', { status: 200 }));
    await mailpitSender('http://mailpit:8025/', http as unknown as typeof fetch)(mail);
    const [url, init] = http.mock.calls[0] ?? [];
    expect(url).toBe('http://mailpit:8025/api/v1/send');
    expect(JSON.parse(String(init?.body))).toMatchObject({ To: [{ Email: MAIL_TO }], ReplyTo: [{ Email: 'eva@example.com' }], Subject: mail.subject });
  });
});
