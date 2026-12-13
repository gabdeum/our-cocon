// Spec 093 FR-007, SC-004: a review account's assistant calls send nothing to PostHog. The token's
// `review` claim (access_token_hook) marks the caller once Supabase has accepted the token.
import type { IncomingMessage } from 'node:http';
import { describe, expect, it, vi } from 'vitest';
import { analyticsFor, type McpAnalytics } from './analytics.js';
import { authenticate } from './auth.js';

const token = (claims: Record<string, unknown>) => `h.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.s`;
const request = (t: string) => ({ headers: { authorization: `Bearer ${t}` } }) as IncomingMessage;
const config = { supabaseUrl: 'http://supabase', supabaseAnonKey: 'anon' };
const userId = '0b9f3c1e-2a4d-4e5f-8a6b-7c8d9e0f1a2b';
const accepted = vi.fn(async () => new Response(JSON.stringify({ id: userId })));

describe('review callers', () => {
  it('reads the review claim from an accepted token', async () => {
    expect(await authenticate(request(token({ client_id: 'c1', review: true })), config, accepted)).toMatchObject({ userId, review: true });
    const normal = await authenticate(request(token({ client_id: 'c1' })), config, accepted);
    expect(normal?.review).toBeUndefined();
  });

  it('never sends a review caller’s user id', () => {
    const capture = vi.fn();
    const captureError = vi.fn();
    const analytics: McpAnalytics = {
      forCaller: () => ({ track: capture, identify: vi.fn(), reset: vi.fn(), register: vi.fn(), pause: vi.fn() }),
      forFeed: () => ({ track: capture, identify: vi.fn(), reset: vi.fn(), register: vi.fn(), pause: vi.fn() }),
      captureError,
      shutdown: async () => undefined,
    };
    const forReviewer = analyticsFor(analytics, { review: true });
    forReviewer.forCaller(userId, null).track('mcp_rate_limited', { assistant: 'chatgpt', scope: 'minute' });
    forReviewer.captureError(userId, { tool: 'list_events', name: 'Error', code: null });
    expect(capture).not.toHaveBeenCalled();
    expect(captureError).not.toHaveBeenCalled();
    analyticsFor(analytics, {}).forCaller(userId, null).track('mcp_rate_limited', { assistant: 'chatgpt', scope: 'minute' });
    expect(capture).toHaveBeenCalledTimes(1);
  });
});
