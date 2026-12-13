import { createHash } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createClient } from '@supabase/supabase-js';
import { loadOutgoingCalendarFeed, redeemEventIcsTicket } from '@cocon/data';
import type { Database, EventIcsTicket, OutgoingCalendarFeed } from '@cocon/schemas';
import { errorDetails, type McpAnalytics } from '../analytics.js';
import type { McpConfig } from '../config.js';
import { rateLimit } from '../rate-limit.js';
import { buildIcs, icsFileName } from './ics.js';

/**
 * Spec 098: the outgoing calendars' feeds (`/{token}.ics`, FR-001) and one Plan's file
 * (`/p/{ticket}.ics`, FR-013), served at cal.ourcocon.com (build plan Q3). Signed out: the
 * token or ticket is the only credential, and the database applies every privacy rule (Q2).
 *
 * Never logged: the token, the path or a title (FR-012). Errors answer with an empty body.
 */

const FEED_PATH = /^\/([A-Za-z0-9_-]{43})\.ics$/;
const PLAN_PATH = /^\/p\/([A-Za-z0-9_-]{43})\.ics$/;

/** At most 2,000 Plans go out; the database keeps the closest to today and says when it cut. */
export const FEED_CAP = 2000;

export type UserAgentFamily = 'google' | 'microsoft' | 'apple' | 'other';

/** Which calendar app fetched the feed, for `outgoing_feed_fetched` (never the whole User-Agent). */
export function userAgentFamily(ua: string | undefined): UserAgentFamily {
  if (!ua) return 'other';
  if (/google/i.test(ua)) return 'google';
  if (/microsoft|outlook|exchange|msoffice/i.test(ua)) return 'microsoft';
  if (/iphone|ipad|mac ?os|macintosh|calendaragent|dataaccessd|cfnetwork|darwin|\bios\//i.test(ua)) return 'apple';
  return 'other';
}

export interface FeedDeps {
  config: Pick<McpConfig, 'env' | 'appUrl' | 'supabaseUrl' | 'supabaseAnonKey'>;
  analytics: McpAnalytics;
  log: (line: string) => void;
  /** The calendar for a token (tests pass a fake). */
  loadFeed?: (token: string) => Promise<OutgoingCalendarFeed | null>;
  /** A ticket's Plan, once (tests pass a fake). */
  redeemTicket?: (ticket: string) => Promise<EventIcsTicket | null>;
  /** Fetches per token per 10 minutes, and per address per minute (tests lower them). */
  limits?: { token?: number; address?: number };
}

/** A strong ETag: the body's sha256. */
const etagOf = (body: string) => `"${createHash('sha256').update(body).digest('base64url')}"`;

function matchesEtag(header: string | string[] | undefined, etag: string): boolean {
  const value = Array.isArray(header) ? header.join(',') : header;
  if (!value) return false;
  return value.split(',').some((v) => {
    const t = v.trim();
    return t === '*' || t.replace(/^W\//, '') === etag;
  });
}

/** `attachment` with the title as the file name: plain ASCII first, then the exact name (RFC 6266). */
function disposition(title: string): string {
  const name = icsFileName(title);
  // eslint-disable-next-line no-control-regex -- every character outside printable ASCII
  const ascii = name.replace(/[^\x20-\x7e]/g, '_');
  // RFC 8187 allows fewer characters than encodeURIComponent leaves alone.
  const encoded = encodeURIComponent(name).replace(/['()*!]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

/**
 * Handles a request when its path is one of the feed's; returns false otherwise, so the server
 * answers as before. `ip` is the caller's address (Cloudflare's, passed on by Caddy).
 */
export function createCalendarFeed(deps: FeedDeps) {
  const { config, analytics, log } = deps;
  const anon = createClient<Database>(config.supabaseUrl, config.supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const loadFeed = deps.loadFeed ?? ((token: string) => loadOutgoingCalendarFeed(anon, token));
  const redeemTicket = deps.redeemTicket ?? ((ticket: string) => redeemEventIcsTicket(anon, ticket));
  // FR-003. Calendar apps poll every few minutes to hours; Google's and Microsoft's fetchers share
  // addresses across many people, so the address limit only stops floods.
  const perToken = rateLimit(deps.limits?.token ?? 30, 10 * 60_000);
  const perAddress = rateLimit(deps.limits?.address ?? 600, 60_000);
  // outgoing_feed_fetched: at most once per calendar an hour (in memory, Q12).
  const fetchedNotice = rateLimit(1, 60 * 60_000);

  const write = (entry: Record<string, unknown>) => log(JSON.stringify({ time: new Date().toISOString(), env: config.env, ...entry }));

  const empty = (res: ServerResponse, status: number, headers: Record<string, string> = {}) => {
    res.writeHead(status, { 'cache-control': 'no-store', ...headers });
    res.end();
  };

  return function handle(req: IncomingMessage, res: ServerResponse, path: string, ip: string): boolean {
    const feed = FEED_PATH.exec(path);
    const plan = feed ? null : PLAN_PATH.exec(path);
    if (!feed && !plan) {
      // Any other .ics address is simply not found, without a database call.
      if (!path.endsWith('.ics')) return false;
      empty(res, 404);
      return true;
    }
    const kind = feed ? 'feed' : 'plan';
    const started = performance.now();
    const done = (status: number, extra: Record<string, unknown> = {}) =>
      write({ event: 'calendar_feed', kind, status, duration_ms: Math.round(performance.now() - started), ...extra });

    // A ticket works once: HEAD would spend it, so only GET.
    const allowed = feed ? ['GET', 'HEAD'] : ['GET'];
    if (!allowed.includes(req.method ?? '')) {
      empty(res, 405, { allow: allowed.join(', ') });
      done(405);
      return true;
    }
    const secret = (feed?.[1] ?? plan?.[1]) as string;
    if (!perAddress.take(ip) || (feed && !perToken.take(secret))) {
      empty(res, 429, { 'retry-after': '60' });
      done(429);
      return true;
    }

    if (feed) {
      void serveFeed(req, res, secret, done);
    } else {
      void servePlan(res, secret, done);
    }
    return true;
  };

  async function serveFeed(req: IncomingMessage, res: ServerResponse, token: string, done: (status: number, extra?: Record<string, unknown>) => void) {
    let data: OutgoingCalendarFeed | null;
    try {
      data = await loadFeed(token);
    } catch (error) {
      const d = errorDetails('calendar_feed', error);
      analytics.captureError('calendar-feed', d);
      empty(res, 500);
      done(500, { code: d.code ?? d.name });
      return;
    }
    // FR-002, SC-006: unknown, reset or deleted.
    if (!data) {
      empty(res, 404);
      done(404);
      return;
    }
    const calendar = data.calendar.id;
    if (data.truncated) write({ event: 'calendar_feed_truncated', level: 'warning', calendar, plans: data.plans.length, cap: FEED_CAP });
    let body: string;
    try {
      body = buildIcs({
        name: data.calendar.name,
        language: data.calendar.language,
        timeZone: data.calendar.time_zone,
        slotTimes: data.calendar.slot_times,
        plans: data.plans,
        appUrl: config.appUrl,
      });
    } catch (error) {
      const d = errorDetails('calendar_feed', error);
      analytics.captureError('calendar-feed', d);
      empty(res, 500);
      done(500, { calendar, code: d.code ?? d.name });
      return;
    }
    // FR-011: an ETag of the body; a calendar app that already has it gets a 304.
    const etag = etagOf(body);
    const headers = { etag, 'cache-control': 'private, max-age=300' };
    if (matchesEtag(req.headers['if-none-match'], etag)) {
      res.writeHead(304, headers);
      res.end();
      done(304, { calendar });
      return;
    }
    res.writeHead(200, { ...headers, 'content-type': 'text/calendar; charset=utf-8', 'content-length': String(Buffer.byteLength(body)) });
    res.end(req.method === 'HEAD' ? undefined : body);
    done(200, { calendar, plans: data.plans.length });
    // Spec 093 FR-007: nothing about a review account.
    if (req.method === 'GET' && !data.review && fetchedNotice.take(calendar)) {
      try {
        analytics.forFeed(calendar).track('outgoing_feed_fetched', {
          calendar_id: calendar,
          plan_count: data.plans.length,
          user_agent_family: userAgentFamily(req.headers['user-agent']),
        });
      } catch {
        // Analytics never fails a fetch.
      }
    }
  }

  async function servePlan(res: ServerResponse, ticket: string, done: (status: number, extra?: Record<string, unknown>) => void) {
    let data: EventIcsTicket | null;
    try {
      data = await redeemTicket(ticket);
    } catch (error) {
      const d = errorDetails('event_ics', error);
      analytics.captureError('calendar-feed', d);
      empty(res, 500);
      done(500, { code: d.code ?? d.name });
      return;
    }
    if (!data) {
      empty(res, 404);
      done(404);
      return;
    }
    let body: string;
    try {
      body = buildIcs({
        name: null,
        language: data.calendar.language,
        timeZone: data.calendar.time_zone,
        slotTimes: data.calendar.slot_times,
        plans: [data.plan],
        appUrl: config.appUrl,
        single: { date: data.date },
      });
    } catch (error) {
      const d = errorDetails('event_ics', error);
      // Spec 093 FR-007: nothing about a review account.
      if (!data.review) analytics.captureError(data.user_id, d);
      empty(res, 500);
      done(500, { code: d.code ?? d.name });
      return;
    }
    res.writeHead(200, {
      'content-type': 'text/calendar; charset=utf-8',
      'content-length': String(Buffer.byteLength(body)),
      'content-disposition': disposition(data.plan.title),
      'cache-control': 'no-store',
    });
    res.end(body);
    done(200, { plans: 1 });
    // Spec 093 FR-007: nothing about a review account.
    if (data.review) return;
    try {
      analytics.forCaller(data.user_id, null).track('event_ics_downloaded', { event_id: data.plan.id, source: data.source });
    } catch {
      // Analytics never fails a download.
    }
  }
}
