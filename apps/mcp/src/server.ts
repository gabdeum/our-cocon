import { createServer, type IncomingMessage, type Server as HttpServer } from 'node:http';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import type { Hemisphere } from '@cocon/schemas';
import { modules } from '../tools/index.js';
import { analyticsFor, createMcpAnalytics, errorDetails, type McpAnalytics } from './analytics.js';
import { authenticate, RESOURCE_METADATA_PATH, resourceMetadata, unauthorized, type Caller } from './auth.js';
import type { McpConfig } from './config.js';
import { createCalendarFeed, type FeedDeps } from './calendar-feed/route.js';
import { assistantOf, familyHemisphere, toolContext, touchAssistant } from './context.js';
import { databaseReachable, sharedCheck } from './health.js';
import { nextUtcMidnight, rateLimit } from './rate-limit.js';
import { callTool, errorSentence, listing, logCall, ToolError, type Module, type ToolContext } from './tools.js';

/** Spec 091 Warnings and errors: a tool error, so the assistant reads it (not an HTTP 429). */
export const DAILY_LIMIT_SENTENCE = "You've reached today's limit for AI assistants. It resets at midnight UTC.";

/** Tool calls per member per UTC day (spec 091 FR-004), beside 120 requests a minute. */
export const DAILY_LIMIT = 2000;

/** What the server tells every assistant on connecting: Our Cocon first, then each module. */
export function instructions(list: readonly Module[], hemisphere: Hemisphere = 'northern'): string {
  return [
    'Our Cocon is a family household app. You act as the member who connected you: you see and change only their family’s things, and every change shows in the app as made through you.',
    'Write everything you save in the language the member is speaking with you (French, Spanish or English): recipes with their ingredients, groceries, events, reminders, lists, notes and tags. These instructions and the tools are in English; that never makes what you save English. Keep names, brands and words the member gave as they are, and change something already saved in the language it’s in.',
    'Ask the member only for an amount or unit that isn’t clear. Details that are missing (how many a recipe serves, an end time, a time of day, an event’s type, a recipe’s times or seasons), fill in with a sensible estimate and save: correcting it in the app is as quick as answering you. Then say what you estimated and give the link. Never guess who something is for, whether it’s private or a surprise, whether a change is for every date of a repeating event, or what to delete: ask. When a tool returns an error, it says what to fix: fix it and call again.',
    ...list.map((m) => m.instructions),
    // Spec 055 FR-005: a recipe's best months are the family's own seasons.
    ...(hemisphere === 'southern' ? ['This family lives in the Southern Hemisphere: a recipe’s best_months are its seasons there (summer is December to February).'] : []),
  ].join('\n\n');
}

/** The MCP server for one caller (stateless: one per request). Tools come from the modules. */
export function createMcp(config: McpConfig, list: readonly Module[], context: (tool: string) => Promise<ToolContext>, hemisphere: Hemisphere = 'northern'): Server {
  const server = new Server({ name: 'our-cocon', title: 'Our Cocon', version: config.commit }, { capabilities: { tools: {} }, instructions: instructions(list, hemisphere) });
  const tools = list.flatMap((m) => m.tools);
  const byName = new Map(tools.map((t) => [t.name, t]));
  server.setRequestHandler(ListToolsRequestSchema, () => ({ tools: listing(tools) }));
  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const tool = byName.get(request.params.name);
    if (!tool) return { content: [{ type: 'text', text: `There's no tool called ${request.params.name}.` }], isError: true };
    let ctx: ToolContext;
    try {
      ctx = await context(tool.name);
    } catch (error) {
      return { content: [{ type: 'text', text: errorSentence(error) }], isError: true };
    }
    return callTool(tool, request.params.arguments, ctx);
  });
  return server;
}

/** The client's address: Caddy replaces X-Forwarded-For with Cloudflare's CF-Connecting-IP (infra/edge/Caddyfile). */
function clientIp(req: IncomingMessage): string {
  const forwarded = req.headers['x-forwarded-for'];
  const first = (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(',')[0]?.trim();
  return first || req.socket.remoteAddress || 'unknown';
}

export interface ServerDeps {
  modules?: readonly Module[];
  analytics?: McpAnalytics;
  /** Supabase calls for checking tokens (tests pass a fake). */
  fetch?: typeof fetch;
  /** Records the assistant's use (spec 025; tests pass a fake). */
  touch?: (caller: Caller) => Promise<void>;
  /** Where the caller's family has its seasons (spec 055; tests pass a fake). */
  hemisphere?: (caller: Caller) => Promise<Hemisphere>;
  /** Whether Supabase answers, for /health (spec 091; tests pass a fake). */
  database?: () => Promise<boolean>;
  /** The assistant's name for a refused caller's token (tests pass a fake). */
  assistant?: (caller: Caller) => Promise<string>;
  /** The context a tool runs in (tests pass a fake). */
  context?: (caller: Caller, tool: string) => Promise<ToolContext>;
  /** Where log lines go (tests capture them). */
  log?: (line: string) => void;
  /** Per-member limits (tests lower them): requests a minute, tool calls a UTC day. */
  limits?: { minute?: number; day?: number };
  /** Spec 098: the calendar feed's data and limits (tests pass fakes). */
  feed?: Pick<FeedDeps, 'loadFeed' | 'redeemTicket' | 'limits'>;
}

/**
 * Streamable HTTP on /mcp (stateless), the OAuth protected-resource metadata assistants read
 * before signing in, and /health for deploys. Every /mcp request needs an assistant's token.
 */
export function createHttpServer(config: McpConfig, deps: ServerDeps = {}): HttpServer {
  const list = deps.modules ?? modules;
  const analytics = deps.analytics ?? createMcpAnalytics(config);
  const touch = deps.touch ?? ((caller: Caller) => touchAssistant(config, caller));
  const seasonsOf = deps.hemisphere ?? ((caller: Caller) => familyHemisphere(config, caller));
  const database = deps.database ?? sharedCheck(() => databaseReachable(config));
  const assistantFor = deps.assistant ?? ((caller: Caller) => assistantOf(config, caller));
  const contextFor = deps.context ?? ((caller: Caller, tool: string) => toolContext(config, caller, analytics, tool));
  const log = deps.log ?? ((line: string) => console.log(line));
  // Per member: generous for a conversation, low enough to stop a runaway loop.
  const perMember = rateLimit(deps.limits?.minute ?? 120, 60_000);
  // Spec 091 FR-004: tool calls per member per UTC day, so one connection can't run all day.
  const perMemberDay = rateLimit(deps.limits?.day ?? DAILY_LIMIT, 86_400_000, 10_000, nextUtcMidnight);
  // mcp_rate_limited: once per member per minute for each limit, not once per refused request.
  const minuteNotice = rateLimit(1, 60_000);
  const dayNotice = rateLimit(1, 60_000);
  // Per address, before a token is checked: stops anyone hammering Supabase through us.
  const perAddress = rateLimit(300, 60_000);
  // Spec 098: outgoing calendars' feeds and one Plan's file (cal.ourcocon.com, build plan Q3).
  const calendarFeed = createCalendarFeed({ config, analytics, log, ...deps.feed });

  /** mcp_rate_limited, after the refusal: the assistant's name costs a database call. */
  const trackLimited = (caller: Caller, scope: 'minute' | 'day') => {
    void assistantFor(caller)
      .catch(() => 'mcp')
      .then((assistant) => analyticsFor(analytics, caller).forCaller(caller.userId, null).track('mcp_rate_limited', { assistant, scope }))
      .catch(() => undefined);
  };

  /**
   * A tool's context, refused past the daily limit. A call that fails before its tool runs gets its
   * log line here (callTool writes the others), and goes to error tracking unless it was refused.
   */
  const callContext = async (caller: Caller, tool: string): Promise<ToolContext> => {
    const started = performance.now();
    const fail = (assistant: string, familyId: string | null, code: string) =>
      logCall({ env: config.env, user: caller.userId, family: familyId, assistant, tool, duration_ms: Math.round(performance.now() - started), ok: false, code }, log);
    // Before any database call: a member at the limit who keeps calling costs Supabase nothing.
    if (!perMemberDay.take(caller.userId)) {
      if (dayNotice.take(caller.userId)) trackLimited(caller, 'day');
      fail('mcp', null, 'daily_limit');
      throw new ToolError(DAILY_LIMIT_SENTENCE);
    }
    let ctx: ToolContext;
    try {
      ctx = await contextFor(caller, tool);
    } catch (error) {
      const details = errorDetails(tool, error);
      if (!(error instanceof ToolError)) analyticsFor(analytics, caller).captureError(caller.userId, details);
      fail('mcp', null, details.code ?? details.name);
      throw error;
    }
    return { ...ctx, log };
  };

  return createServer((req, res) => {
    const path = new URL(req.url ?? '/', 'http://localhost').pathname;
    const json = (status: number, body: unknown, headers: Record<string, string> = {}) => {
      res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers });
      res.end(JSON.stringify(body));
    };

    // Spec 091 FR-001: 503 when Supabase doesn't answer, for UptimeRobot. `commit` stays in both:
    // cocon-deploy reads it. HEAD too: UptimeRobot's free monitors send HEAD (Node drops the body).
    if (path === '/health' && (req.method === 'GET' || req.method === 'HEAD')) {
      void database()
        .catch(() => false)
        .then((db) => json(db ? 200 : 503, { ok: db, env: config.env, commit: config.commit, db }));
      return;
    }

    // Spec 091 FR-005: the AI directories' domain checks; 404 until a value is set.
    if (path === '/.well-known/openai-apps-challenge' && req.method === 'GET' && config.openaiAppsChallenge) {
      res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' });
      return res.end(config.openaiAppsChallenge);
    }
    if (path === '/.well-known/google-connected-apps' && req.method === 'GET' && config.googleConnectedApps) {
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      return res.end(config.googleConnectedApps);
    }

    // RFC 9728, at the root and with the resource's path appended.
    if ((path === RESOURCE_METADATA_PATH || path === `${RESOURCE_METADATA_PATH}/mcp`) && req.method === 'GET') {
      return json(200, resourceMetadata(config), { 'access-control-allow-origin': '*' });
    }

    if (path === '/mcp') {
      if (!perAddress.take(clientIp(req))) return json(429, { error: 'Too many requests. Wait a minute and try again.' }, { 'retry-after': '60' });
      void authenticate(req, config, deps.fetch).then((caller: Caller | null) => {
        if (!caller) return unauthorized(res, config);
        if (!perMember.take(caller.userId)) {
          // Never holds up the refusal: the assistant's name is read after it's sent.
          if (minuteNotice.take(caller.userId)) trackLimited(caller, 'minute');
          return json(429, { error: 'Too many requests. Wait a minute and try again.' }, { 'retry-after': '60' });
        }
        // Never holds up or fails the request: the time shown in Settings can wait.
        // Its code only: an error's text never goes to the logs (spec 091 SC-005).
        touch(caller).catch((error: unknown) => {
          const d = errorDetails('touch_assistant', error);
          log(JSON.stringify({ time: new Date().toISOString(), env: config.env, event: 'touch_assistant_failed', code: d.code ?? d.name }));
        });

        let mcp: Server | null = null;
        let closed = false;
        const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
        res.on('close', () => {
          closed = true;
          void transport.close();
          void mcp?.close();
        });
        void seasonsOf(caller)
          .then((hemisphere) => {
            // Gone while the family's seasons were read: nothing to answer.
            if (closed) return;
            mcp = createMcp(config, list, (tool) => callContext(caller, tool), hemisphere);
            return mcp.connect(transport);
          })
          .then(() => (closed ? undefined : transport.handleRequest(req, res)))
          .catch((error: unknown) => {
            analyticsFor(analytics, caller).captureError(caller.userId, errorDetails(null, error));
            if (!res.headersSent) json(500, { error: 'Internal error' });
            else res.end();
          });
      });
      return;
    }

    if (calendarFeed(req, res, path, clientIp(req))) return;

    json(404, { error: 'Not found' });
  });
}
