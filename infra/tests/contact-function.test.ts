import { afterEach, describe, expect, it, vi } from 'vitest';
import { ContactAppMessage, ContactMessage, contactTopics, helpContactTopic } from '../../packages/schemas/contact';
import { addressKey, appMail, CLIENT_IP_HEADER, contactMail, ipKey, handle, MAIL_FROM, MAIL_TO, mailpitSender, resendSender, type Deps, type Mail } from '../../supabase/functions/contact/handler';

// Spec 090 FR-008: the website's contact endpoint (supabase/functions/contact), with fakes.
const SITE = 'https://ourcocon.com';
const TOKEN = 'eva.member.token';
const MEMBER = { email: 'eva@example.com', familyId: 'fam-1', memberId: 'mem-1' };
const form = { name: 'Eva', email: 'Eva@Example.com', topic: 'assistant', message: 'Claude can’t find our Cocon.', website: '' };

function deps(over: Partial<Deps> = {}) {
  const sent: Mail[] = [];
  const d = {
    siteUrl: SITE,
    hashSalt: 'test-salt',
    parse: (body: unknown) => ContactMessage.safeParse(body),
    parseApp: (body: unknown) => ContactAppMessage.safeParse(body),
    appTopics: helpContactTopic,
    member: vi.fn(async (jwt: string) => (jwt === TOKEN ? MEMBER : null)),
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

// Spec 103 FR-003: the app's "Write to us", with the member's token, from any origin or none.
describe('contact endpoint, from the app', () => {
  const details = { version: '1.4.0', platform: 'ios', os: '18.2', device: 'iPhone 15', language: 'fr' };
  const message = { topic: 'problem', message: 'The timer stopped.', appDetails: details };
  const fromApp = (body: unknown, headers: Record<string, string> = {}) =>
    new Request('http://kong:8000/functions/v1/contact', {
      method: 'POST',
      headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json', ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });

  it('SC-001: sends it reply-to the account email, with the topic, the ids and the app details', async () => {
    const d = deps();
    const res = await handle(fromApp(message), d);
    expect(res.status).toBe(200);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(d.member).toHaveBeenCalledWith(TOKEN);
    expect(d.sent).toEqual([
      {
        subject: 'Contact: Something isn’t working',
        replyTo: 'eva@example.com',
        text: [
          'From: eva@example.com',
          'Topic: Something isn’t working',
          'From the app · fam-1 · mem-1',
          '',
          'The timer stopped.',
          '',
          'App details',
          'Version: 1.4.0',
          'Platform: ios 18.2',
          'Device: iPhone 15',
          'Language: fr',
          '',
        ].join('\n'),
      },
    ]);
  });

  it('maps the topics, and leaves the details out when they are off', () => {
    expect(appMail({ topic: 'idea', message: 'Hi' }, MEMBER, deps()).subject).toBe('Contact: An idea for Our Cocon');
    const mail = appMail({ topic: 'question', message: 'Hi' }, MEMBER, deps());
    expect(mail.subject).toBe('Contact: Something else');
    expect(mail.text).not.toContain('App details');
    expect(appMail({ topic: 'idea', message: 'Hi', appDetails: { ...details, build: '42' } }, MEMBER, deps()).text).toContain('Version: 1.4.0 (42)');
  });

  it('works from the web app\'s origin, and from the iPhone with none', async () => {
    expect((await handle(fromApp(message, { Origin: 'https://app.ourcocon.com' }), deps())).status).toBe(200);
    expect((await handle(fromApp(message), deps())).status).toBe(200);
  });

  it('SC-002: refuses a bad token, an assistant\'s or none, and sends nothing', async () => {
    const d = deps();
    expect((await handle(fromApp(message, { Authorization: 'Bearer not-a-member' }), d)).status).toBe(401);
    // No token from elsewhere than the site: the site's origin check refuses it.
    expect((await handle(fromApp(message, { Authorization: '', Origin: 'https://app.ourcocon.com' }), d)).status).toBe(403);
    expect(d.attempt).not.toHaveBeenCalled();
    expect(d.send).not.toHaveBeenCalled();
  });

  it('SC-002: refuses a too long or empty message, and an address the app sends', async () => {
    const d = deps();
    expect((await handle(fromApp({ ...message, message: 'a'.repeat(5001) }), d)).status).toBe(400);
    expect((await handle(fromApp({ ...message, message: '  ' }), d)).status).toBe(400);
    expect((await handle(fromApp({ ...message, email: 'boss@ourcocon.com' }), d)).status).toBe(400);
    expect((await handle(fromApp('{not json'), d)).status).toBe(400);
    expect((await handle(fromApp(message, { 'Content-Length': '20000' }), d)).status).toBe(413);
    expect(d.send).not.toHaveBeenCalled();
  });

  it('SC-002: the 6th message in an hour is refused, counted on the account\'s address', async () => {
    const counts = new Map<string, number>();
    const attempt = vi.fn(async (who: string) => {
      counts.set(who, (counts.get(who) ?? 0) + 1);
      return (counts.get(who) ?? 0) <= 5;
    });
    const d = deps({ attempt });
    const statuses = [];
    for (let i = 0; i < 6; i++) statuses.push((await handle(fromApp(message), d)).status);
    expect(statuses).toEqual([200, 200, 200, 200, 200, 429]);
    expect(attempt.mock.calls[0]?.[0]).toBe(await addressKey('app:eva@example.com', 'test-salt'));
    expect(attempt.mock.calls[0]?.[0]).not.toBe(await addressKey('eva@example.com', 'test-salt'));
    expect(d.send).toHaveBeenCalledTimes(5);
  });

  it('answers the web app\'s preflight for the token header; the site\'s stays as it is', async () => {
    const pre = (origin: string, headers: string) =>
      new Request('http://kong/functions/v1/contact', { method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Headers': headers } });
    // What supabase-js's functions.invoke asks for from the web app.
    const app = await handle(pre('https://app.ourcocon.com', 'authorization, apikey, content-type, x-client-info'), deps());
    expect(app.status).toBe(204);
    expect(app.headers.get('Access-Control-Allow-Headers')).toBe('authorization, apikey, x-client-info, content-type');
    expect((await handle(pre('https://evil.example', 'content-type'), deps())).status).toBe(403);
    const site = await handle(pre(SITE, 'content-type'), deps());
    expect(site.headers.get('Access-Control-Allow-Origin')).toBe(SITE);
  });

  it('a failed send logs neither the message nor the address', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const d = deps({ send: vi.fn(async () => { throw new Error('Resend answered 503'); }) });
    expect((await handle(fromApp(message), d)).status).toBe(502);
    const logged = JSON.stringify(log.mock.calls);
    expect(logged).not.toContain('timer stopped');
    expect(logged).not.toContain('eva@example.com');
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
