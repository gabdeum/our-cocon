import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// The edge's Caddyfile, read as text. Spec 090: the website's hosts and the public contact endpoint.
const caddy = readFileSync(join(resolve(import.meta.dirname, '../..'), 'infra/edge/Caddyfile'), 'utf8');
const site = (host: string) => new RegExp(`^${host.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')} \\{\\n([\\s\\S]*?)^\\}`, 'm').exec(caddy)?.[1] ?? '';

describe('Caddyfile (spec 090)', () => {
  it('serves the website on the bare domain, and staging on www-staging', () => {
    expect(site('{$COCON_DOMAIN}')).toContain('reverse_proxy prod-site:8080');
    expect(site('www-staging.{$COCON_DOMAIN}')).toContain('reverse_proxy staging-site:8080');
  });

  it('www sends every path to the bare domain with a 301', () => {
    expect(site('www.{$COCON_DOMAIN}')).toContain('redir https://{$COCON_DOMAIN}{uri} 301');
  });

  it('every host only takes Cloudflare, with the origin certificate and the security headers', () => {
    for (const host of ['{$COCON_DOMAIN}', 'www.{$COCON_DOMAIN}', 'www-staging.{$COCON_DOMAIN}']) expect(site(host)).toContain('import site');
  });

  it('opens the contact function, with CORS for the website only', () => {
    expect(caddy).toMatch(/@private not path [^\n]* \/functions\/v1\/contact[ \n]/);
    expect(site('api.{$COCON_DOMAIN}')).toContain('import api prod {$PROD_ANON_KEY} https://{$COCON_DOMAIN}');
    expect(site('api-staging.{$COCON_DOMAIN}')).toContain('import api staging {$STAGING_ANON_KEY} https://www-staging.{$COCON_DOMAIN}');
    expect(caddy).toContain('respond @contact_preflight 204');
    // Security review: the per-IP limit gets Cloudflare's client IP (overwriting the caller's), bodies stop at 16 KB.
    expect(caddy).toContain('request_header @contact X-Cocon-Client-Ip {client_ip}');
    expect(caddy).toMatch(/request_body @contact \{\n\t\tmax_size 16KB\n\t\}/);
    expect(caddy).toMatch(/header @contact \{\n\t\tAccess-Control-Allow-Origin \{args\[2\]\}\n[\s\S]*?defer\n/);
  });

  it('opens only the subscription function\'s two endpoints (spec 095), with small bodies', () => {
    expect(caddy).toMatch(/@private not path [^\n]* \/functions\/v1\/app-store\/verify \/functions\/v1\/app-store\/notifications\n/);
    expect(caddy).not.toMatch(/@private not path [^\n]* \/functions\/v1\/app-store[ \n*]/);
    expect(caddy).toMatch(/request_body @app_store \{\n\t\tmax_size 64KB\n\t\}/);
  });
});
