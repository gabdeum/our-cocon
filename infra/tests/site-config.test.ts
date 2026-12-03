import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// Spec 090: the website container's start script (infra/web/site/write-config.sh), run for real
// on a copy of a built page, with SITE_HTML pointing at it.
const script = resolve(import.meta.dirname, '../web/site/write-config.sh');
const PAGE = [
  '<head>',
  '<!--robots-->',
  '</head>',
  '<!--store:link--><a class="btn btn-ink" href="__APP_STORE_URL__" data-cta="app_store">Download on the App Store</a><!--/store-->',
  '<!--store:soon--><span class="btn btn-soft btn-static">Coming soon to the App Store</span><!--/store-->',
  '<!--store:link--><a href="__APP_STORE_URL__">iPhone app</a><!--/store-->',
  '<!--store:soon--><a href="/#download">iPhone app</a><!--/store-->',
  '',
].join('\n');

function start(env: Record<string, string>) {
  const html = mkdtempSync(join(tmpdir(), 'cocon-site-html-'));
  const csp = join(html, 'csp.conf');
  writeFileSync(join(html, 'index.html'), PAGE);
  writeFileSync(join(html, 'robots.txt'), 'User-agent: *\nAllow: /\n');
  const result = spawnSync('sh', [script], {
    encoding: 'utf8',
    env: { PATH: process.env.PATH, SITE_HTML: html, SITE_CSP_FILE: csp, COCON_ENV: 'prod', SUPABASE_URL: 'https://api.ourcocon.com', ...env },
  });
  const read = (f: string) => (existsSync(join(html, f)) ? readFileSync(join(html, f), 'utf8') : null);
  return { status: result.status, stderr: result.stderr, read };
}

describe('website start script (write-config.sh)', () => {
  it('no App Store link yet: "Coming soon to the App Store", not a link (FR-005)', () => {
    const { status, read } = start({});
    expect(status).toBe(0);
    const page = read('index.html');
    expect(page).toContain('Coming soon to the App Store');
    expect(page).toContain('<a href="/#download">iPhone app</a>');
    expect(page).not.toContain('Download on the App Store');
    expect(page).not.toContain('__APP_STORE_URL__');
  });

  it('with the App Store link: the ink buttons link to it', () => {
    const url = 'https://apps.apple.com/app/our-cocon/id1234567890';
    const page = start({ APP_STORE_URL: url }).read('index.html');
    expect(page).toContain(`<a class="btn btn-ink" href="${url}" data-cta="app_store">Download on the App Store</a>`);
    expect(page).toContain(`<a href="${url}">iPhone app</a>`);
    expect(page).not.toContain('Coming soon');
  });

  it('refuses an App Store link elsewhere, or one that could break out of the page', () => {
    expect(start({ APP_STORE_URL: 'https://evil.example/app' }).status).not.toBe(0);
    expect(start({ APP_STORE_URL: 'https://apps.apple.com/x"onclick="y' }).status).not.toBe(0);
    expect(start({ APP_STORE_URL: 'https://apps.apple.com/x#a' }).status).not.toBe(0);
  });

  it('staging says noindex on every page and in robots.txt; prod doesn\'t (FR-003)', () => {
    const staging = start({ COCON_ENV: 'staging', SUPABASE_URL: 'https://api-staging.ourcocon.com' });
    expect(staging.read('index.html')).toContain('<meta name="robots" content="noindex">');
    expect(staging.read('robots.txt')).toBe('User-agent: *\nDisallow: /\n');
    const prod = start({});
    expect(prod.read('index.html')).not.toContain('noindex');
    expect(prod.read('robots.txt')).toBe('User-agent: *\nAllow: /\n');
  });

  it('writes config.js: the contact function and PostHog', () => {
    const config = start({ POSTHOG_KEY: 'phc_abc', POSTHOG_HOST: 'https://eu.i.posthog.com' }).read('config.js');
    expect(config).toContain('contactUrl: "https://api.ourcocon.com/functions/v1/contact"');
    expect(config).toContain('posthogKey: "phc_abc" || undefined');
    expect(config).toContain('env: "prod"');
  });

  it('writes each .well-known file only when its value is set (FR-004: unset is a 404, not an empty 200)', () => {
    const none = start({});
    expect(none.read('.well-known/openai-apps-challenge')).toBeNull();
    expect(none.read('.well-known/google-connected-apps')).toBeNull();
    const json = '{"connected_apps":[{"id":"x"}]}';
    const both = start({ OPENAI_APPS_CHALLENGE: 'oa-challenge-123', GOOGLE_CONNECTED_APPS: json });
    expect(both.read('.well-known/openai-apps-challenge')).toBe('oa-challenge-123');
    expect(both.read('.well-known/google-connected-apps')).toBe(`${json}\n`);
  });

  it('the CSP lets the pages call only this environment\'s Supabase and PostHog (security review)', () => {
    const csp = start({ POSTHOG_HOST: 'https://eu.i.posthog.com' }).read('csp.conf');
    expect(csp).toContain("connect-src 'self' https://api.ourcocon.com https://eu.i.posthog.com;");
    expect(csp).toContain("script-src 'self';");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(start({}).read('csp.conf')).toContain("connect-src 'self' https://api.ourcocon.com;");
  });

  it('stops without its environment, or with a value that could break out of config.js', () => {
    expect(start({ COCON_ENV: 'dev' }).status).not.toBe(0);
    expect(start({ SUPABASE_URL: '' }).status).not.toBe(0);
    expect(start({ POSTHOG_KEY: 'a";alert(1);"' }).status).not.toBe(0);
  });
});
