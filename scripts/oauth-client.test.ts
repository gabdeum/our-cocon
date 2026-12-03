import { describe, expect, it, vi } from 'vitest';
import { checkRedirectUri, oauthClient, USAGE } from './oauth-client.js';

const SECRET = 'sb_secret_9f8e7d6c5b4a';

/** Supabase Auth's admin API: records what it was sent, answers as given. */
function supabase(status = 201, body: unknown = { client_id: 'c1d2e3f4-0000-4000-8000-000000000001', client_name: 'Gemini', client_secret: SECRET }) {
  const calls: { url: string; method: string; body: unknown; auth: string | null }[] = [];
  const fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), method: init?.method ?? 'GET', body: init?.body ? JSON.parse(String(init.body)) : null, auth: new Headers(init?.headers).get('authorization') });
    return new Response(status === 204 ? null : JSON.stringify(body), { status });
  });
  const lines: string[] = [];
  return { calls, lines, config: { url: 'http://api-gw:8000', serviceKey: 'service', fetch: fetch as typeof globalThis.fetch, out: (l: string) => lines.push(l) } };
}

describe('oauth-client (spec 091 FR-007)', () => {
  it('creates a confidential client for exact https redirect URIs and prints the secret once', async () => {
    const { calls, lines, config } = supabase();
    await oauthClient(['create', 'Gemini', 'https://gemini.google.com/oauth/callback'], config);
    expect(calls).toEqual([
      {
        url: 'http://api-gw:8000/auth/v1/admin/oauth/clients',
        method: 'POST',
        auth: 'Bearer service',
        body: {
          client_name: 'Gemini',
          redirect_uris: ['https://gemini.google.com/oauth/callback'],
          grant_types: ['authorization_code', 'refresh_token'],
          response_types: ['code'],
          token_endpoint_auth_method: 'client_secret_basic',
        },
      },
    ]);
    expect(lines.filter((l) => l.includes(SECRET))).toEqual([`Client secret: ${SECRET}`]);
    expect(lines[0]).toBe('Client ID:     c1d2e3f4-0000-4000-8000-000000000001');
  });

  it('refuses anything but exact https URIs, before calling Supabase', async () => {
    for (const uri of ['http://gemini.google.com/cb', 'https://*.google.com/cb', 'https://gemini.google.com/cb#x', 'not a url']) expect(() => checkRedirectUri(uri)).toThrow();
    const { calls, config } = supabase();
    await expect(oauthClient(['create', 'Gemini', 'http://example.com/cb'], config)).rejects.toThrow('must start with https://');
    await expect(oauthClient(['create', 'Gemini'], config)).rejects.toThrow(USAGE);
    expect(calls).toEqual([]);
  });

  it('says so when Supabase gives no secret (no confidential clients in this version)', async () => {
    const { config } = supabase(201, { client_id: 'c1d2e3f4-0000-4000-8000-000000000001' });
    await expect(oauthClient(['create', 'Gemini', 'https://gemini.google.com/cb'], config)).rejects.toThrow('may not support confidential clients');
  });

  it('lists clients without their secrets', async () => {
    const { lines, config } = supabase(200, { clients: [{ client_id: 'c1d2e3f4-0000-4000-8000-000000000001', client_name: 'Gemini', client_secret: SECRET, token_endpoint_auth_method: 'client_secret_basic', registration_type: 'manual', redirect_uris: ['https://gemini.google.com/cb'] }] });
    await oauthClient(['list'], config);
    expect(lines).toEqual(['c1d2e3f4-0000-4000-8000-000000000001  Gemini  confidential  manual  https://gemini.google.com/cb']);
  });

  it('deletes by client ID', async () => {
    const { calls, lines, config } = supabase(204, '');
    await oauthClient(['delete', 'c1d2e3f4-0000-4000-8000-000000000001'], config);
    expect(calls[0]).toMatchObject({ method: 'DELETE', url: 'http://api-gw:8000/auth/v1/admin/oauth/clients/c1d2e3f4-0000-4000-8000-000000000001' });
    expect(lines).toEqual(['Deleted c1d2e3f4-0000-4000-8000-000000000001. Assistants that used it are disconnected.']);
  });

  it('reports Supabase’s reason, never what was sent', async () => {
    const { config } = supabase(400, { msg: 'redirect_uris invalid' });
    await expect(oauthClient(['create', 'Gemini', 'https://gemini.google.com/cb'], config)).rejects.toThrow('Supabase answered 400: redirect_uris invalid');
  });
});
