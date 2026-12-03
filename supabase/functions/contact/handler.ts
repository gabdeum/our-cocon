// Spec 090 FR-008: the website's contact form (ourcocon.com/contact) posts here, signed out.
// It checks the form (the shared schema, passed in), the honeypot and the limit (5 an hour per
// address, kept as a salted hash), then emails hello@ourcocon.com through Resend with the sender as
// reply-to. The message is never stored or logged: errors log only a status.
// Kept free of Deno and npm imports so the tests run it with fakes (infra/tests/contact-function.test.ts).

export const MAIL_FROM = 'Our Cocon <hello@ourcocon.com>';
export const MAIL_TO = 'hello@ourcocon.com';
const MAX_BODY = 16 * 1024;
/** The visitor's IP, set by Caddy from Cloudflare's CF-Connecting-IP (a caller's own value is overwritten). Absent locally. */
export const CLIENT_IP_HEADER = 'X-Cocon-Client-Ip';

/** What the schema gives back for a valid form (packages/schemas/contact.ts, copied into _shared). */
export interface ContactInput {
  name?: string;
  email: string;
  topic: string;
  message: string;
  website?: string;
}

export interface Mail {
  subject: string;
  text: string;
  replyTo: string;
}

export interface Deps {
  /** CONTACT_SITE_ORIGIN: the one origin the form is served from (prod, staging or local). */
  siteUrl: string | null;
  /** CONTACT_HASH_SALT: the key of the address hash. */
  hashSalt: string | null;
  /** `ContactMessage.safeParse`. */
  parse: (body: unknown) => { success: true; data: ContactInput } | { success: false };
  /** The form's topic labels, for the subject. */
  topics: Readonly<Record<string, string>>;
  /** `contact_attempt(who, ip)` with the service role: false when the address, the IP or everyone hit a limit. */
  attempt: (who: string, ip: string | null) => Promise<boolean>;
  /** Sends one email to hello@; throws when it wasn't accepted. Null when no mailer is set up. */
  send: ((mail: Mail) => Promise<void>) | null;
}

const json = (status: number, body: unknown, cors: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

async function hmac(value: string, salt: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(salt), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', key, enc.encode(value));
  return [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** HMAC-SHA256 of the trimmed, lower-cased address, in hex: the same address always gives the same key. */
export const addressKey = (email: string, salt: string) => hmac(`email:${email.trim().toLowerCase()}`, salt);
/** The same for the visitor's IP: never stored as it is. */
export const ipKey = (ip: string, salt: string) => hmac(`ip:${ip.trim()}`, salt);

/** The email hello@ receives. One line per field; the name can't break into another header line. */
export function contactMail(input: ContactInput, topics: Readonly<Record<string, string>>): Mail {
  const label = topics[input.topic] ?? input.topic;
  // One line, and no <…> that could make the From line show another address than the reply-to.
  const name = input.name?.replace(/[\r\n\t]+/g, ' ').replace(/[<>]/g, '').trim();
  return {
    subject: `Contact: ${label}`,
    replyTo: input.email,
    text: [`From: ${name ? `${name} <${input.email}>` : input.email}`, `Topic: ${label}`, '', input.message, ''].join('\n'),
  };
}

export async function handle(request: Request, deps: Deps): Promise<Response> {
  const origin = request.headers.get('Origin');
  if (!deps.siteUrl) {
    console.error('contact: CONTACT_SITE_ORIGIN is not set');
    return json(500, { error: 'not_configured' });
  }
  // Only the website may call it: a browser elsewhere gets no CORS headers, and a call without
  // an Origin (a script) is refused too.
  if (origin !== deps.siteUrl) return json(403, { error: 'forbidden' });
  const cors = {
    'Access-Control-Allow-Origin': deps.siteUrl,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'content-type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (request.method !== 'POST') return json(405, { error: 'method' }, cors);
  if (!(request.headers.get('Content-Type') ?? '').toLowerCase().startsWith('application/json')) return json(415, { error: 'type' }, cors);

  if (Number(request.headers.get('Content-Length') ?? 0) > MAX_BODY) return json(413, { error: 'too_large' }, cors);
  const raw = await request.text();
  if (raw.length > MAX_BODY) return json(413, { error: 'too_large' }, cors);
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return json(400, { error: 'invalid' }, cors);
  }
  // The honeypot: a person never sees the field, so whatever fills it is a bot. It's told it
  // worked, so it doesn't try another way, and nothing is sent or counted.
  const trap = (body as { website?: unknown } | null)?.website;
  if (typeof trap === 'string' && trap.trim() !== '') return json(200, { ok: true }, cors);

  const parsed = deps.parse(body);
  if (!parsed.success) return json(400, { error: 'invalid' }, cors);
  if (!deps.hashSalt || !deps.send) {
    console.error('contact: CONTACT_HASH_SALT or the mailer is not set');
    return json(500, { error: 'not_configured' }, cors);
  }

  try {
    const ip = request.headers.get(CLIENT_IP_HEADER)?.trim();
    const who = await addressKey(parsed.data.email, deps.hashSalt);
    if (!(await deps.attempt(who, ip ? await ipKey(ip, deps.hashSalt) : null))) return json(429, { error: 'limited' }, cors);
  } catch {
    console.error('contact: the limit check failed');
    return json(500, { error: 'failed' }, cors);
  }
  try {
    await deps.send(contactMail(parsed.data, deps.topics));
  } catch (error) {
    // The mailers' errors carry only the provider's status, never the address or the message.
    console.error(`contact: ${error instanceof Error ? error.message : 'send failed'}`);
    return json(502, { error: 'send_failed' }, cors);
  }
  return json(200, { ok: true }, cors);
}

type Fetch = typeof fetch;

/** Resend's HTTP API (https://resend.com/docs/api-reference/emails/send-email). */
export function resendSender(apiKey: string, http: Fetch = fetch) {
  return async (mail: Mail) => {
    const res = await http('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: MAIL_FROM, to: [MAIL_TO], subject: mail.subject, text: mail.text, reply_to: mail.replyTo }),
    });
    if (!res.ok) throw new Error(`Resend answered ${res.status}`);
  };
}

/** Local Supabase's Mailpit (http://127.0.0.1:54324): the email shows there, nobody gets it. */
export function mailpitSender(url: string, http: Fetch = fetch) {
  return async (mail: Mail) => {
    const res = await http(`${url.replace(/\/$/, '')}/api/v1/send`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        From: { Name: 'Our Cocon', Email: MAIL_TO },
        To: [{ Email: MAIL_TO }],
        ReplyTo: [{ Email: mail.replyTo }],
        Subject: mail.subject,
        Text: mail.text,
      }),
    });
    if (!res.ok) throw new Error(`Mailpit answered ${res.status}`);
  };
}
