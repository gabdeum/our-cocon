import { z } from 'zod';

/** Read once at start-up. Every URL and key comes from the environment (spec 001 FR-002). */
export const McpConfig = z.object({
  env: z.enum(['local', 'staging', 'prod']),
  commit: z.string().min(1),
  port: z.coerce.number().int().positive(),
  /** The assistant-token check Caddy asks (032-later L62): inside Docker only, never routed. */
  checkPort: z.coerce.number().int().positive(),
  supabaseUrl: z.url(),
  /** The public anon key: PostgREST wants it beside the member's token. */
  supabaseAnonKey: z.string().min(1),
  /** The web app, for recipe links in tool results (spec 023). */
  appUrl: z.url(),
  /** This server's own address, as assistants know it (OAuth protected-resource metadata). */
  mcpUrl: z.url(),
  posthogKey: z.string().optional(),
  posthogHost: z.url().optional(),
  /** Spec 091 FR-005: the directories' domain checks, served on /.well-known/ (404 when unset). */
  openaiAppsChallenge: z.string().min(1).max(4096).optional(),
  googleConnectedApps: z
    .string()
    .min(1)
    .max(16_384)
    .refine((text) => {
      try {
        JSON.parse(text);
        return true;
      } catch {
        return false;
      }
    }, 'GOOGLE_CONNECTED_APPS must be JSON')
    .optional(),
});
export type McpConfig = z.infer<typeof McpConfig>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): McpConfig {
  const name = env.COCON_ENV ?? 'local';
  const port = env.MCP_PORT ?? 8787;
  // Locally `pnpm dev` runs the app and this server from the same .env.local.
  const local = name === 'local';
  return McpConfig.parse({
    env: name,
    commit: env.COCON_COMMIT ?? 'dev',
    port,
    checkPort: env.MCP_CHECK_PORT ?? 8788,
    supabaseUrl: env.SUPABASE_URL,
    supabaseAnonKey: env.SUPABASE_ANON_KEY || (local ? env.EXPO_PUBLIC_SUPABASE_ANON_KEY : undefined),
    appUrl: env.APP_URL || (local ? 'http://localhost:8081' : undefined),
    mcpUrl: env.MCP_URL || (local ? `http://localhost:${port}` : undefined),
    posthogKey: env.POSTHOG_KEY || undefined,
    posthogHost: env.POSTHOG_HOST || undefined,
    openaiAppsChallenge: env.OPENAI_APPS_CHALLENGE?.trim() || undefined,
    googleConnectedApps: env.GOOGLE_CONNECTED_APPS?.trim() || undefined,
  });
}
