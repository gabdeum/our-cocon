// Spec 098: the feed's HTTP side, through the real server with fake data. Status codes and
// headers (FR-002, FR-003, FR-011), what's logged (FR-012), sampled events, one Plan's file (FR-013).
import type { AddressInfo } from 'node:net';
import ICAL from 'ical.js';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTracker, type EventIcsTicket, type OutgoingCalendarFeed, type OutgoingPlan } from '@cocon/schemas';
import type { McpAnalytics } from '../analytics.js';
import { loadConfig } from '../config.js';
import { createHttpServer } from '../server.js';
import { userAgentFamily } from './route.js';

const config = loadConfig({
  COCON_ENV: 'staging',
  SUPABASE_URL: 'https://api-staging.ourcocon.com',
  SUPABASE_ANON_KEY: 'anon',
  APP_URL: 'https://app-staging.ourcocon.com',
  MCP_URL: 'https://mcp-staging.ourcocon.com',
});

const TOKEN = 'a'.repeat(43);
const OTHER = 'b'.repeat(43);
const BROKEN = 'c'.repeat(43);
const TICKET = 'd'.repeat(43);
const REVIEW = 'e'.repeat(43);
const REVIEW_CALENDAR = '0c0c0c0c-0000-4000-8000-000000000002';
const CALENDAR = '0c0c0c0c-0000-4000-8000-000000000001';
const PLAN_ID = '0c0c0c0c-0000-4000-8000-0000000000aa';
const USER = '0c0c0c0c-0000-4000-8000-0000000000ff';

const plan: OutgoingPlan = {
  id: PLAN_ID,
  title: 'Léa’s swim: "big" day',
  location: null,
  notes: 'Bring a towel',
  starts_on: '2027-03-06',
  ends_on: '2027-03-06',
  time_type: 'slot',
  slots: ['morning'],
  start_time: null,
  end_time: null,
  recurrence: null,
  created_at: '2026-12-01T10:00:00Z',
  updated_at: '2026-12-02T10:00:00Z',
  matches: true,
  exceptions: [],
};

let truncated = false;
const loadFeed = vi.fn(async (token: string): Promise<OutgoingCalendarFeed | null> => {
  if (token === BROKEN) throw Object.assign(new Error('boom: Léa’s swim'), { code: 'PGRST000' });
  if (token !== TOKEN && token !== REVIEW) return null;
  return {
    calendar: { id: token === REVIEW ? REVIEW_CALENDAR : CALENDAR, name: 'Family plans', include_notes: true, language: 'en', time_zone: 'Europe/Paris', slot_times: null },
    plans: [plan],
    truncated,
    review: token === REVIEW,
  };
});
let tickets = new Set<string>();
/** A Plan the builder can't place (a custom time with no times), to make a build fail. */
let unbuildable = false;
const redeemTicket = vi.fn(async (ticket: string): Promise<EventIcsTicket | null> => {
  if (!tickets.delete(ticket)) return null;
  const p = unbuildable ? { ...plan, time_type: 'custom' as const, slots: [] } : plan;
  return { date: '2027-03-06', calendar: { language: 'en', time_zone: 'Europe/Paris', slot_times: null }, plan: p, user_id: USER, source: 'event_page', review: ticket === REVIEW };
});

const tracked: { id: string; event: string; props: unknown }[] = [];
const tracker = (id: string) =>
  createTracker({ capture: (event, props) => tracked.push({ id, event, props }), identify: () => undefined, group: () => undefined, reset: () => undefined });
const analytics: McpAnalytics = { forCaller: tracker, forFeed: tracker, captureError: vi.fn(), shutdown: async () => undefined };
const quiet: McpAnalytics = { forCaller: () => createTracker(null), forFeed: () => createTracker(null), captureError: () => undefined, shutdown: async () => undefined };
const lines: string[] = [];

const server = createHttpServer(config, {
  modules: [],
  analytics,
  log: (line) => lines.push(line),
  database: async () => true,
  feed: { loadFeed, redeemTicket, limits: { token: 1000, address: 1000 } },
});
let base = '';

beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));
beforeEach(() => {
  truncated = false;
  unbuildable = false;
  tickets = new Set();
});

/** Each request from its own address, so the address limit only counts where a test means it to. */
let n = 0;
const get = (path: string, headers: Record<string, string> = {}, method = 'GET') =>
  fetch(`${base}${path}`, { method, headers: { 'x-forwarded-for': `203.0.113.${(n += 1) % 250}`, ...headers } });

describe('the feed (FR-001, FR-002, FR-011)', () => {
  it('serves a calendar as text/calendar that parses (SC-005)', async () => {
    const res = await get(`/${TOKEN}.ics`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/calendar; charset=utf-8');
    expect(res.headers.get('cache-control')).toBe('private, max-age=300');
    expect(res.headers.get('etag')).toMatch(/^"[A-Za-z0-9_-]{43}"$/);
    const cal = new ICAL.Component(ICAL.parse(await res.text()));
    expect(cal.getFirstPropertyValue('x-wr-calname')).toBe('Family plans');
    expect(cal.getAllSubcomponents('vevent')).toHaveLength(1);
  });

  it('answers HEAD with the headers only', async () => {
    const res = await get(`/${TOKEN}.ics`, {}, 'HEAD');
    expect(res.status).toBe(200);
    expect(res.headers.get('etag')).toBeTruthy();
    expect(await res.text()).toBe('');
  });

  it('answers 304 when the calendar app already has this version', async () => {
    const etag = (await get(`/${TOKEN}.ics`)).headers.get('etag') ?? '';
    const res = await get(`/${TOKEN}.ics`, { 'if-none-match': etag });
    expect(res.status).toBe(304);
    expect(res.headers.get('etag')).toBe(etag);
    expect((await get(`/${TOKEN}.ics`, { 'if-none-match': '"old"' })).status).toBe(200);
  });

  it('is 404 with an empty body for an unknown, reset or deleted token (SC-006)', async () => {
    const res = await get(`/${OTHER}.ics`);
    expect(res.status).toBe(404);
    expect(await res.text()).toBe('');
  });

  it('is 404 for anything that isn’t a token, without asking the database', async () => {
    loadFeed.mockClear();
    for (const path of ['/short.ics', `/${TOKEN}.ics.ics`, `/x/${TOKEN}.ics`, `/${TOKEN}%2e.ics`]) {
      const res = await get(path);
      expect(res.status).toBe(404);
      expect(await res.text()).toBe('');
    }
    expect(loadFeed).not.toHaveBeenCalled();
  });

  it('refuses other methods', async () => {
    const res = await get(`/${TOKEN}.ics`, {}, 'POST');
    expect(res.status).toBe(405);
    expect(res.headers.get('allow')).toBe('GET, HEAD');
  });

  it('is 500 with an empty body when it fails, logging neither the token nor the error’s text', async () => {
    lines.length = 0;
    const res = await get(`/${BROKEN}.ics`);
    expect(res.status).toBe(500);
    expect(await res.text()).toBe('');
    expect(lines.join('\n')).toContain('"code":"PGRST000"');
    expect(lines.join('\n')).not.toMatch(new RegExp(`${BROKEN}|Léa|boom`));
  });

  it('logs a warning with the calendar id when it kept only the closest 2,000 Plans', async () => {
    truncated = true;
    lines.length = 0;
    await get(`/${TOKEN}.ics`);
    const warning = lines.map((l) => JSON.parse(l) as Record<string, unknown>).find((l) => l.event === 'calendar_feed_truncated');
    expect(warning).toMatchObject({ level: 'warning', calendar: CALENDAR, cap: 2000 });
  });
});

describe('rate limits (FR-003)', () => {
  it('limits each token', async () => {
    const limited = createHttpServer(config, { modules: [], analytics: quiet, log: () => undefined, database: async () => true, feed: { loadFeed, redeemTicket, limits: { token: 2 } } });
    await new Promise<void>((resolve) => limited.listen(0, resolve));
    const url = `http://127.0.0.1:${(limited.address() as AddressInfo).port}/${TOKEN}.ics`;
    try {
      const statuses = [];
      for (let i = 0; i < 3; i++) statuses.push((await fetch(url, { headers: { 'x-forwarded-for': `198.51.100.${i}` } })).status);
      expect(statuses).toEqual([200, 200, 429]);
    } finally {
      await new Promise<void>((resolve) => limited.close(() => resolve()));
    }
  });

  it('limits each address', async () => {
    const limited = createHttpServer(config, { modules: [], analytics: quiet, log: () => undefined, database: async () => true, feed: { loadFeed, redeemTicket, limits: { address: 2 } } });
    await new Promise<void>((resolve) => limited.listen(0, resolve));
    const url = (t: string) => `http://127.0.0.1:${(limited.address() as AddressInfo).port}/${t}.ics`;
    try {
      const statuses = [];
      for (const t of [TOKEN, OTHER, TOKEN]) statuses.push((await fetch(url(t), { headers: { 'x-forwarded-for': '198.51.100.9' } })).status);
      expect(statuses).toEqual([200, 404, 429]);
    } finally {
      await new Promise<void>((resolve) => limited.close(() => resolve()));
    }
  });
});

describe('logs and analytics (FR-012, Tracking)', () => {
  it('never logs the token, the path or a title', async () => {
    lines.length = 0;
    await get(`/${TOKEN}.ics`);
    await get(`/${OTHER}.ics`);
    const all = lines.join('\n');
    expect(all).not.toContain(TOKEN);
    expect(all).not.toContain(OTHER);
    expect(all).not.toContain('swim');
    expect(all).not.toContain('.ics');
    expect(JSON.parse(lines[0] ?? '{}')).toMatchObject({ event: 'calendar_feed', kind: 'feed', status: 200, calendar: CALENDAR, plans: 1 });
  });

  it('sends outgoing_feed_fetched at most once per calendar an hour, with the calendar app’s family', async () => {
    await get(`/${TOKEN}.ics`, { 'user-agent': 'Google-Calendar-Importer' });
    await get(`/${TOKEN}.ics`);
    // This file fetches the same calendar many times within the hour: one event in all.
    expect(tracked.filter((t) => t.event === 'outgoing_feed_fetched')).toHaveLength(1);
    const sent = tracked.find((t) => t.event === 'outgoing_feed_fetched');
    expect(sent?.id).toBe(CALENDAR);
    expect(sent?.props).toEqual({ calendar_id: CALENDAR, plan_count: 1, user_agent_family: expect.stringMatching(/^(google|microsoft|apple|other)$/) });
  });

  it('tells calendar apps apart', () => {
    expect(userAgentFamily('Google-Calendar-Importer')).toBe('google');
    expect(userAgentFamily('Microsoft Office/16.0 (Macintosh; Mac OS X 14.4)')).toBe('microsoft');
    expect(userAgentFamily('Outlook-iOS/2.0')).toBe('microsoft');
    expect(userAgentFamily('iOS/17.4 (21E219) dataaccessd/1.0')).toBe('apple');
    expect(userAgentFamily('macOS/14.4 (23E214) CalendarAgent/1000')).toBe('apple');
    expect(userAgentFamily('Thunderbird/115')).toBe('other');
    expect(userAgentFamily('Radios-Calendar/1.0')).toBe('other');
    expect(userAgentFamily(undefined)).toBe('other');
  });
});

describe('one Plan (FR-013)', () => {
  it('downloads a ticket’s Plan once, named after its title', async () => {
    tickets.add(TICKET);
    const res = await get(`/p/${TICKET}.ics`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/calendar; charset=utf-8');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('content-disposition')).toBe(
      `attachment; filename="L_a_s swim big day.ics"; filename*=UTF-8''${encodeURIComponent('Léa’s swim big day.ics')}`,
    );
    const body = await res.text();
    expect(body).toContain('METHOD:PUBLISH');
    new ICAL.Component(ICAL.parse(body));
    expect(tracked.at(-1)).toEqual({ id: USER, event: 'event_ics_downloaded', props: { event_id: PLAN_ID, source: 'event_page' } });
    expect((await get(`/p/${TICKET}.ics`)).status).toBe(404);
  });

  it('only answers GET, so nothing spends a ticket by looking', async () => {
    tickets.add(TICKET);
    expect((await get(`/p/${TICKET}.ics`, {}, 'HEAD')).status).toBe(405);
    expect(tickets.has(TICKET)).toBe(true);
  });
});

describe('review accounts (spec 093 FR-007)', () => {
  it('send nothing to PostHog, from a feed or a download', async () => {
    const before = tracked.length;
    expect((await get(`/${REVIEW}.ics`)).status).toBe(200);
    tickets.add(REVIEW);
    expect((await get(`/p/${REVIEW}.ics`)).status).toBe(200);
    expect(tracked.length).toBe(before);
  });

  it('send no error either when a download fails', async () => {
    const captureError = vi.mocked(analytics.captureError);
    captureError.mockClear();
    unbuildable = true;
    tickets.add(REVIEW);
    expect((await get(`/p/${REVIEW}.ics`)).status).toBe(500);
    expect(captureError).not.toHaveBeenCalled();
    tickets.add(TICKET);
    expect((await get(`/p/${TICKET}.ics`)).status).toBe(500);
    expect(captureError).toHaveBeenCalledWith(USER, expect.objectContaining({ tool: 'event_ics' }));
  });
});

describe('everything else', () => {
  it('still answers 404 as JSON', async () => {
    const res = await get('/nothing');
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'Not found' });
  });
});
