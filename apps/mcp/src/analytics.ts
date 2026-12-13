import { PostHog } from 'posthog-node';
import { z } from 'zod';
import { createTracker, type Tracker } from '@cocon/schemas';
import type { McpConfig } from './config.js';

/**
 * What an unexpected failure says about itself (spec 091 FR-003): the tool, the error's class and
 * its code. Never its message or stack: a database error's text can quote the family's recipe.
 */
export interface ErrorDetails {
  /** The tool called, or null for the HTTP handler. */
  tool: string | null;
  name: string;
  code: string | null;
}

export interface McpAnalytics {
  /** A tracker for one member's call: user id and family only (constitution VI). */
  forCaller(userId: string, familyId: string | null): Tracker;
  /**
   * Spec 098: a tracker for an outgoing calendar's feed, fetched signed out by a calendar app.
   * Keyed on the calendar's id, with no person profile: nobody is identified by a fetch.
   */
  forFeed(calendarId: string): Tracker;
  /** PostHog error tracking, with a scrubbed error built from the details alone. */
  captureError(distinctId: string, details: ErrorDetails): void;
  shutdown(): Promise<void>;
}

const silent: McpAnalytics = { forCaller: () => createTracker(null), forFeed: () => createTracker(null), captureError: () => undefined, shutdown: async () => undefined };

/** The analytics for one caller: nothing at all for a review account (spec 093 FR-007, SC-004). */
export function analyticsFor(analytics: McpAnalytics, caller: { review?: boolean }): McpAnalytics {
  return caller.review ? silent : analytics;
}

/** A new error carrying only the details: the original's message and stack never leave the server. */
export function scrubbedError(details: ErrorDetails): Error {
  const error = new Error(`${details.tool ?? 'mcp request'} failed${details.code ? ` (${details.code})` : ''}`);
  error.name = details.name;
  error.stack = `${error.name}: ${error.message}`;
  return error;
}

/** The class and code of anything thrown: a Postgres or PostgREST code, else the error's name. */
export function errorDetails(tool: string | null, error: unknown): ErrorDetails {
  const e = error as { code?: unknown; name?: unknown } | null;
  const name = typeof e?.name === 'string' && /^[A-Za-z][\w.]{0,59}$/.test(e.name) ? e.name : 'Error';
  const code = typeof e?.code === 'string' && /^[\w.-]{1,40}$/.test(e.code) ? e.code : null;
  return { tool, name, code };
}

/**
 * PostHog for this environment's project; nothing when no key is set. One server answers many
 * members at once, so each call gets its own tracker instead of sharing an identity.
 */
export function createMcpAnalytics(config: Pick<McpConfig, 'posthogKey' | 'posthogHost'>): McpAnalytics {
  if (!config.posthogKey) return silent;
  const posthog = new PostHog(config.posthogKey, config.posthogHost ? { host: config.posthogHost } : {});
  return {
    forCaller(userId, familyId) {
      const tracker = createTracker({
        capture: (event, properties) =>
          posthog.capture({ distinctId: userId, event, properties, ...(familyId ? { groups: { family: familyId } } : {}) }),
        identify: () => undefined,
        group: () => undefined,
        reset: () => undefined,
      });
      // Validates the ids (uuids only), as the app's tracker does.
      tracker.identify(userId, familyId);
      return tracker;
    },
    forFeed(calendarId) {
      const id = z.uuid().parse(calendarId);
      return createTracker({
        capture: (event, properties) => posthog.capture({ distinctId: id, event, properties: { ...properties, $process_person_profile: false } }),
        identify: () => undefined,
        group: () => undefined,
        reset: () => undefined,
      });
    },
    captureError(distinctId, details) {
      posthog.captureException(scrubbedError(details), distinctId, { tool: details.tool, error_class: details.name, error_code: details.code });
    },
    shutdown: () => posthog.shutdown(),
  };
}
