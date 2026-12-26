import { z } from 'zod';

/**
 * Where a write came from (spec 004 FR-003): 'app', or the assistant's name ('claude', 'chatgpt',
 * 'gemini', any other MCP client). The database decides it from the token (`_request_source`),
 * so the app can never record a write as an assistant's.
 */
export const WriteSource = z.string().regex(/^[a-z0-9-]{1,40}$/);
export type WriteSource = z.infer<typeof WriteSource>;

/** The assistants Settings › AI assistants lists, in its order (spec 025 FR-001). */
export const KnownAssistant = z.enum(['claude', 'chatgpt', 'gemini']);
export type KnownAssistant = z.infer<typeof KnownAssistant>;
/** Our Cocon's page in the assistants that list it: they connect from there, not from a pasted address (spec 100 FR-011, spec 025). */
export const ASSISTANT_LISTING_URLS: Partial<Record<KnownAssistant, string>> = {
  claude: 'https://claude.ai/directory/our-cocon',
  chatgpt: 'https://chatgpt.com/plugins/plugin_asdk_app_6b1d8e5118848191b4921f1c49ddd07f?open_in_app',
};
/** An assistant in OC-Connect's events: a listed one, or 'other' for an app the database can't name. */
export const ConnectionAssistant = z.enum([...KnownAssistant.options, 'other']);
export type ConnectionAssistant = z.infer<typeof ConnectionAssistant>;
