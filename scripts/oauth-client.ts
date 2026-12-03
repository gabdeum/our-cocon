/**
 * Spec 091 FR-007: OAuth clients registered ahead of time, for an AI directory's portal that asks
 * for a client ID and secret (Gemini's) instead of registering itself. Confidential clients: the
 * assistant proves itself with the secret at the token endpoint (client_secret_basic). Through
 * Supabase Auth's admin API with the service key, so it works the same on Supabase Cloud.
 *
 *   create <name> <https redirect URI>...   Prints the client ID, and the secret once
 *   list                                    Every client: ID, name, type, redirect URIs (never secrets)
 *   delete <client ID>                      Assistants using it are disconnected
 *
 * On the server: `sudo cocon-oauth-client <env> <command> ...` (docs/operations.md). Locally:
 * `pnpm oauth-client <command> ...` against local Supabase.
 */

export interface OAuthClientConfig {
  url: string;
  serviceKey: string;
  fetch?: typeof fetch;
  /** Where the answer goes (stdout); errors are thrown. */
  out?: (line: string) => void;
}

interface Client {
  client_id: string;
  client_name?: string;
  client_secret?: string;
  token_endpoint_auth_method?: string;
  registration_type?: string;
  redirect_uris?: string[];
}

export const USAGE = 'Usage: oauth-client create <name> <https redirect URI>... | list | delete <client ID>';

/** Exact https URIs only: no wildcard, fragment or credentials (an assistant's callback, as given). */
export function checkRedirectUri(uri: string): string {
  let parsed: URL;
  try {
    parsed = new URL(uri);
  } catch {
    throw new Error(`${uri} isn't a URL. Give the exact redirect URI the portal shows.`);
  }
  if (parsed.protocol !== 'https:') throw new Error(`${uri} must start with https://.`);
  if (uri.includes('*') || parsed.hash || parsed.username || parsed.password) throw new Error(`${uri} must be one exact address: no *, # or user name.`);
  return uri;
}

async function request(config: OAuthClientConfig, method: string, path: string, body?: unknown): Promise<unknown> {
  const res = await (config.fetch ?? fetch)(`${config.url}/auth/v1/admin/oauth/clients${path}`, {
    method,
    headers: { apikey: config.serviceKey, authorization: `Bearer ${config.serviceKey}`, ...(body ? { 'content-type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(15_000),
  });
  const text = await res.text();
  if (!res.ok) {
    // Supabase's own reason (msg), never anything we sent.
    let reason = '';
    try {
      const parsed = JSON.parse(text) as { msg?: unknown; message?: unknown; error_description?: unknown };
      const said = parsed.msg ?? parsed.error_description ?? parsed.message;
      reason = typeof said === 'string' ? `: ${said.slice(0, 200)}` : '';
    } catch {
      // Not JSON: the status says enough.
    }
    const hint = res.status === 404 ? ' (is the OAuth server turned on, and does this Supabase Auth version have its admin API?)' : '';
    throw new Error(`Supabase answered ${res.status}${reason}${hint}`);
  }
  return text ? (JSON.parse(text) as unknown) : null;
}

const describe = (c: Client) =>
  `${c.client_id}  ${c.client_name ?? '(no name)'}  ${c.token_endpoint_auth_method === 'none' ? 'public' : 'confidential'}  ${c.registration_type ?? ''}  ${(c.redirect_uris ?? []).join(' ')}`.replace(/ {3,}/g, '  ');

export async function oauthClient(args: readonly string[], config: OAuthClientConfig): Promise<void> {
  const out = config.out ?? ((line: string) => console.log(line));
  const [command, ...rest] = args;

  if (command === 'create') {
    const [name, ...uris] = rest;
    if (!name?.trim() || name.length > 100 || uris.length === 0) throw new Error(USAGE);
    const redirect_uris = uris.map(checkRedirectUri);
    const client = (await request(config, 'POST', '', {
      client_name: name.trim(),
      redirect_uris,
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'client_secret_basic',
    })) as Client;
    if (!client.client_secret) throw new Error(`Created ${client.client_id}, but Supabase gave no secret: this Supabase Auth version may not support confidential clients. Delete it with: delete ${client.client_id}`);
    out(`Client ID:     ${client.client_id}`);
    out(`Client secret: ${client.client_secret}`);
    out('Copy the secret into the portal now: it is shown only once (it is kept hashed). Lost it? Delete this client and create another.');
    return;
  }

  if (command === 'list' && rest.length === 0) {
    const answer = (await request(config, 'GET', '?per_page=1000')) as { clients?: Client[] } | Client[] | null;
    const clients = Array.isArray(answer) ? answer : (answer?.clients ?? []);
    if (clients.length === 0) out('No OAuth clients.');
    for (const c of clients) out(describe({ ...c, client_secret: undefined }));
    return;
  }

  if (command === 'delete' && rest.length === 1 && rest[0]) {
    if (!/^[\w-]{8,100}$/.test(rest[0])) throw new Error(`${rest[0]} isn't a client ID. Find it with: list`);
    await request(config, 'DELETE', `/${rest[0]}`);
    out(`Deleted ${rest[0]}. Assistants that used it are disconnected.`);
    return;
  }

  throw new Error(USAGE);
}

/** Local development: the URL and service key from the Supabase CLI (never printed). */
async function localConfig(): Promise<OAuthClientConfig | null> {
  const { execFileSync } = await import('node:child_process');
  try {
    const out = execFileSync('pnpm', ['exec', 'supabase', 'status', '-o', 'json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    const status = JSON.parse(out.slice(out.indexOf('{'))) as Record<string, string | undefined>;
    return status.API_URL && status.SERVICE_ROLE_KEY ? { url: status.API_URL, serviceKey: status.SERVICE_ROLE_KEY } : null;
  } catch {
    return null;
  }
}

// CLI: SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node oauth-client.mjs <command> (or `pnpm oauth-client` locally).
if (import.meta.url === `file://${process.argv[1]}`) {
  const { SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: serviceKey } = process.env;
  const config = url && serviceKey ? { url, serviceKey } : await localConfig();
  if (!config) {
    console.error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are not set, and local Supabase is not running.');
    process.exit(1);
  }
  oauthClient(process.argv.slice(2), config).catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
}
