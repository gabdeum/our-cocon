// Spec 090 FR-008: the website's contact form (ourcocon.com/contact) posts here, signed out.
// It checks the form (the shared schema, passed in), the honeypot and the limit (5 an hour per
// address, kept as a salted hash), then emails hello@ourcocon.com through Resend with the sender as
// reply-to. The message is never stored or logged: errors log only a status.
// Spec 103 FR-003: the app's "Write to us" posts here too, with the member's own token
// (`Authorization: Bearer`), from any origin or none (the iPhone app sends none). The token is
// checked by Supabase Auth; the reply-to is the account's email, never one the app sends; the same
// limit counts the account's address,
// apart from the form's. A bearer token is never sent by a browser on its own, so no
// other site can use this path for someone, and the site's path keeps its origin check.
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

/** What the app's schema gives back (`ContactAppMessage`). */
export interface AppInput {
  topic: string;
  message: string;
  appDetails?: { version: string; build?: string; platform: string; os: string; device: string; language: string };
}

/** The member behind a token, from Supabase Auth and their member row. */
export interface Member {
  email: string;
  familyId: string;
  memberId: string;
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
  /** `ContactAppMessage.safeParse`. */
  parseApp: (body: unknown) => { success: true; data: AppInput } | { success: false };
  /** The in-app topics as the form's (problem → not_working…). */
  appTopics: Readonly<Record<string, string>>;
  /** A member's own token (never an assistant's or the service key), checked by Supabase Auth; null otherwise. */
  member: (jwt: string) => Promise<Member | null>;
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

/** The email for a message from the app: the member's address, the family and member ids, and the app details when on. */
export function appMail(input: AppInput, member: Member, deps: Pick<Deps, 'topics' | 'appTopics'>): Mail {
  const topic = deps.appTopics[input.topic] ?? 'other';
  const label = deps.topics[topic] ?? topic;
  const d = input.appDetails;
  const details = d
    ? ['', 'App details', `Version: ${d.build ? `${d.version} (${d.build})` : d.version}`, `Platform: ${d.platform} ${d.os}`, `Device: ${d.device}`, `Language: ${d.language}`]
    : [];
  return {
    subject: `Contact: ${label}`,
    replyTo: member.email,
    text: [`From: ${member.email}`, `Topic: ${label}`, `From the app · ${member.familyId} · ${member.memberId}`, '', input.message, ...details, ''].join('\n'),
  };
}

const bearer = (request: Request) => /^Bearer\s+(\S+)$/i.exec(request.headers.get('Authorization') ?? '')?.[1] ?? null;

/**
 * The app's CORS answer: any origin (the web app's, or none from the iPhone), with the headers
 * supabase-js's `functions.invoke` sends, as the other functions allow (security review).
 */
const APP_CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info, content-type',
  'Access-Control-Max-Age': '86400',
};

async function readJson(request: Request, cors: Record<string, string>): Promise<{ body: unknown } | { error: Response }> {
  if (!(request.headers.get('Content-Type') ?? '').toLowerCase().startsWith('application/json')) return { error: json(415, { error: 'type' }, cors) };
  if (Number(request.headers.get('Content-Length') ?? 0) > MAX_BODY) return { error: json(413, { error: 'too_large' }, cors) };
  const raw = await request.text();
  if (raw.length > MAX_BODY) return { error: json(413, { error: 'too_large' }, cors) };
  try {
    return { body: JSON.parse(raw) };
  } catch {
    return { error: json(400, { error: 'invalid' }, cors) };
  }
}

/** Counts the attempt, then sends: 429 past the limit, 502 when the mailer refused. */
async function limitAndSend(request: Request, deps: Deps, limitKey: string, mail: () => Mail, cors: Record<string, string>): Promise<Response> {
  if (!deps.hashSalt || !deps.send) {
    console.error('contact: CONTACT_HASH_SALT or the mailer is not set');
    return json(500, { error: 'not_configured' }, cors);
  }
  try {
    const ip = request.headers.get(CLIENT_IP_HEADER)?.trim();
    const who = await addressKey(limitKey, deps.hashSalt);
    if (!(await deps.attempt(who, ip ? await ipKey(ip, deps.hashSalt) : null))) return json(429, { error: 'limited' }, cors);
  } catch {
    console.error('contact: the limit check failed');
    return json(500, { error: 'failed' }, cors);
  }
  try {
    await deps.send(mail());
  } catch (error) {
    // The mailers' errors carry only the provider's status, never the address or the message.
    console.error(`contact: ${error instanceof Error ? error.message : 'send failed'}`);
    return json(502, { error: 'send_failed' }, cors);
  }
  return json(200, { ok: true }, cors);
}

/** Spec 103: a message from the app, with the member's token. */
async function handleApp(request: Request, deps: Deps, jwt: string): Promise<Response> {
  if (request.method !== 'POST') return json(405, { error: 'method' }, APP_CORS);
  const read = await readJson(request, APP_CORS);
  if ('error' in read) return read.error;
  let member: Member | null;
  try {
    member = await deps.member(jwt);
  } catch {
    console.error('contact: the token check failed');
    return json(500, { error: 'failed' }, APP_CORS);
  }
  if (!member) return json(401, { error: 'unauthorized' }, APP_CORS);
  const parsed = deps.parseApp(read.body);
  if (!parsed.success) return json(400, { error: 'invalid' }, APP_CORS);
  const found = member;
  // Counted apart from the website's form (security review), so nobody can use up a member's
  // in-app messages by posting the form with their address.
  return limitAndSend(request, deps, `app:${found.email}`, () => appMail(parsed.data, found, deps), APP_CORS);
}

export async function handle(request: Request, deps: Deps): Promise<Response> {
  const origin = request.headers.get('Origin');
  const jwt = bearer(request);
  if (jwt) return handleApp(request, deps, jwt);
  // The app's preflight (a browser asking to send the token's header), from the web app's origin.
  if (
    request.method === 'OPTIONS' &&
    origin !== deps.siteUrl &&
    (request.headers.get('Access-Control-Request-Headers') ?? '').toLowerCase().split(',').map((h) => h.trim()).includes('authorization')
  ) {
    return new Response(null, { status: 204, headers: APP_CORS });
  }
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
  const read = await readJson(request, cors);
  if ('error' in read) return read.error;
  const body = read.body;
  // The honeypot: a person never sees the field, so whatever fills it is a bot. It's told it
  // worked, so it doesn't try another way, and nothing is sent or counted.
  const trap = (body as { website?: unknown } | null)?.website;
  if (typeof trap === 'string' && trap.trim() !== '') return json(200, { ok: true }, cors);

  const parsed = deps.parse(body);
  if (!parsed.success) return json(400, { error: 'invalid' }, cors);
  const form = parsed.data;
  return limitAndSend(request, deps, form.email, () => contactMail(form, deps.topics), cors);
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
