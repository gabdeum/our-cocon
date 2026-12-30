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
    expect(site('api.{$COCON_DOMAIN}')).toContain('import api prod {$PROD_ANON_KEY} https://{$COCON_DOMAIN} https://app.{$COCON_DOMAIN}');
    expect(site('api-staging.{$COCON_DOMAIN}')).toContain('import api staging {$STAGING_ANON_KEY} https://www-staging.{$COCON_DOMAIN} https://app-staging.{$COCON_DOMAIN}');
    expect(caddy).toContain('respond @contact_preflight 204');
    expect(caddy).toMatch(/@contact_preflight \{\n\t\tmethod OPTIONS\n\t\tpath \/functions\/v1\/contact\n\t\tnot header Origin \{args\[3\]\}\n/);
    expect(caddy).toMatch(/header @contact_preflight \{\n\t\tAccess-Control-Allow-Origin \{args\[2\]\}\n\t\tAccess-Control-Allow-Methods "POST, OPTIONS"\n\t\tAccess-Control-Allow-Headers content-type\n/);
    // Security review: the per-IP limit gets Cloudflare's client IP (overwriting the caller's), bodies stop at 16 KB.
    expect(caddy).toContain('request_header @contact X-Cocon-Client-Ip {client_ip}');
    expect(caddy).toMatch(/request_body @contact \{\n\t\tmax_size 16KB\n\t\}/);
    expect(caddy).toMatch(/@contact_site \{\n\t\tpath \/functions\/v1\/contact\n\t\tnot header Origin \{args\[3\]\}\n/);
    expect(caddy).toMatch(/header @contact_site \{\n\t\tAccess-Control-Allow-Origin \{args\[2\]\}\n[\s\S]*?defer\n/);
  });

  it('lets the web app write to us from Help & feedback, signed in, from its own origin only (spec 103)', () => {
    expect(caddy).toMatch(/@contact_app_preflight \{\n\t\tmethod OPTIONS\n\t\tpath \/functions\/v1\/contact\n\t\theader Origin \{args\[3\]\}\n/);
    expect(caddy).toMatch(/header @contact_app_preflight \{\n\t\tAccess-Control-Allow-Origin \{args\[3\]\}\n\t\tAccess-Control-Allow-Methods "POST, OPTIONS"\n\t\tAccess-Control-Allow-Headers "authorization, apikey, x-client-info, content-type"\n/);
    expect(caddy).toContain('respond @contact_app_preflight 204');
    expect(caddy).toMatch(/@contact_app \{\n\t\tpath \/functions\/v1\/contact\n\t\theader Origin \{args\[3\]\}\n/);
    expect(caddy).toMatch(/header @contact_app \{\n\t\tAccess-Control-Allow-Origin \{args\[3\]\}\n\t\t-Access-Control-Allow-Credentials\n[\s\S]*?defer\n/);
  });

  it('opens only the subscription function\'s two endpoints (spec 095), with small bodies', () => {
    expect(caddy).toMatch(/@private not path [^\n]* \/functions\/v1\/app-store\/verify \/functions\/v1\/app-store\/notifications\n/);
    expect(caddy).not.toMatch(/@private not path [^\n]* \/functions\/v1\/app-store[ \n*]/);
    expect(caddy).toMatch(/request_body @app_store \{\n\t\tmax_size 64KB\n\t\}/);
  });

  it('takes a whole note from a shared list\'s guest (spec 117), and no more', () => {
    expect(caddy).toMatch(/request_body @shared_list \{\n\t\tmax_size 64KB\n\t\}/);
  });

  it('opens gift-preview for members, with small bodies (spec 107)', () => {
    expect(caddy).toMatch(/@private not path [^\n]* \/functions\/v1\/gift-preview[ \n]/);
    expect(caddy).toMatch(/request_body @gift_preview \{\n\t\tmax_size 4KB\n\t\}/);
  });

  it('opens titles for members, with small bodies (spec 109)', () => {
    expect(caddy).toMatch(/@private not path [^\n]* \/functions\/v1\/titles[ \n]/);
    expect(caddy).toMatch(/request_body @titles \{\n\t\tmax_size 4KB\n\t\}/);
  });

  it('opens list-sources for members, with small bodies (spec 112)', () => {
    expect(caddy).toMatch(/@private not path [^\n]* \/functions\/v1\/list-sources[ \n]/);
    expect(caddy).toMatch(/request_body @list_sources \{\n\t\tmax_size 4KB\n\t\}/);
  });

  it('serves only the calendar feed paths at cal. and cal-staging., from that environment\'s MCP server (spec 098)', () => {
    for (const [host, env] of [['cal.{$COCON_DOMAIN}', 'prod'], ['cal-staging.{$COCON_DOMAIN}', 'staging']] as const) {
      const block = site(host);
      expect(block).toContain('import site');
      expect(block).toContain('@feed path_regexp ^/(p/)?[A-Za-z0-9_-]{43}\\.ics$');
      expect(block).toContain('respond @notfeed 404');
      expect(block).toMatch(new RegExp(`reverse_proxy @feed ${env}-mcp:8787 \\{\\n\\t\\theader_up X-Forwarded-For \\{client_ip\\}`));
      // Security review: a handle block would run before (site)'s abort and let non-Cloudflare callers in.
      expect(block).not.toMatch(/^\thandle\b/m);
    }
  });

  it('refuses .ics at the mcp. hosts, so the feed has one address (spec 098)', () => {
    for (const host of ['mcp.{$COCON_DOMAIN}', 'mcp-staging.{$COCON_DOMAIN}']) expect(site(host)).toContain('@ics path *.ics\n\trespond @ics 404');
  });
});
