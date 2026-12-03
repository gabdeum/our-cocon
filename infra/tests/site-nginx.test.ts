import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// Spec 090: the website's nginx (infra/web/site/nginx.conf), read as text like the AASA test.
const root = resolve(import.meta.dirname, '../..');
const nginx = readFileSync(join(root, 'infra/web/site/nginx.conf'), 'utf8');
const dockerfile = readFileSync(join(root, 'infra/docker/site.Dockerfile'), 'utf8');
const block = (location: string) => new RegExp(`location ${location.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')} \\{([^}]*)\\}`).exec(nginx)?.[1] ?? '';

describe('website nginx', () => {
  it.each([
    ['= /.well-known/openai-apps-challenge', 'text/plain'],
    ['= /.well-known/google-connected-apps', 'application/json'],
  ])('%s: %s, the file or a 404, never a redirect (FR-004)', (location, type) => {
    const b = block(location);
    expect(b).toContain(`default_type ${type};`);
    expect(b).toContain('try_files $uri =404;');
    expect(b).not.toMatch(/return 30|rewrite/);
  });

  it('clean addresses, a real 404 page, no redirects with the container\'s port', () => {
    expect(block('/')).toContain('try_files $uri $uri.html =404;');
    expect(block('= /')).toContain('try_files /index.html =404;');
    expect(nginx).toContain('error_page 404 /404.html;');
    expect(nginx).toContain('absolute_redirect off;');
  });

  it('every location sends the security headers (nginx drops inherited ones)', () => {
    const locations = nginx.match(/location [^{]+\{[^}]*\}/g) ?? [];
    expect(locations.length).toBeGreaterThan(5);
    for (const l of locations) expect(l).toContain('include /etc/nginx/site-headers.conf;');
    expect(dockerfile).toContain('COPY infra/web/site/headers.conf /etc/nginx/site-headers.conf');
  });
});
