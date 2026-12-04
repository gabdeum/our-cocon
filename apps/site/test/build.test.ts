import { describe, expect, it } from 'vitest';
import { PAGES, planPrice } from '../build/build';
import { designRuns, must, pageText, readBuilt } from './helpers';

// Spec 090 FR-001 and US1: every page is built from its design file, with the shared header and
// footer; "screens are binding" (constitution III), so every word of the design is on the page.
const DESIGNS: Record<string, string> = {
  'index.html': 'OC-Web-Home',
  'support.html': 'OC-Web-Support',
  'contact.html': 'OC-Web-Contact',
  'privacy.html': 'OC-Web-Privacy',
  'terms.html': 'OC-Web-Terms',
};

describe('the built pages', () => {
  it.each(Object.entries(DESIGNS))('%s has every word of %s, in order', async (file, design) => {
    const text = pageText(await readBuilt(file));
    let from = 0;
    for (const run of designRuns(design)) {
      // A [PLACEHOLDER] in the design is a blank Gabriel fills (FR-007): any text matches it.
      const pattern = new RegExp(run.split(/\[[A-Z0-9][A-Z0-9 ]*\]/).map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.+?'), 'g');
      pattern.lastIndex = from;
      const match = pattern.exec(text);
      expect(match, `"${run}" (after position ${from})`).not.toBeNull();
      from = (match?.index ?? 0) + (match?.[0].length ?? 0);
    }
  });

  it.each(PAGES.map((p) => p.file))('%s has the header, the footer, its title and its share card', async (file) => {
    const html = await readBuilt(file);
    const text = pageText(html);
    for (const run of [...designRuns('OC-Web-Header'), ...designRuns('OC-Web-Footer')]) expect(text).toContain(run);
    const page = must(PAGES.find((p) => p.file === file), file);
    expect(html).toContain(`<title>${page.title}</title>`);
    expect(html).toContain(`<meta property="og:title" content="${page.title}">`);
    expect(html).toMatch(/<meta property="og:description" content="[^"]+">/);
    expect(html).toContain('<meta property="og:image" content="https://ourcocon.com/og.png">');
    expect(html).toContain('<link rel="icon" href="/favicon.svg" type="image/svg+xml">');
    expect(html).toContain('<meta name="viewport" content="width=device-width, initial-scale=1">');
    expect(html).toContain('<!--robots-->');
    expect(html).toContain(`<body data-page="${page.key}">`);
    expect(html).not.toMatch(/\{\{|\}\}/);
  });

  it('links: the web app, "Get the app" to #download, the connection guide, never a hard-coded App Store link (FR-005)', async () => {
    const home = await readBuilt('index.html');
    expect(home).toContain('<a class="btn btn-soft" href="https://app.ourcocon.com" data-cta="web">Use it on the web</a>');
    expect(home).toContain('<a class="nav-cta" href="/#download" data-cta="get_the_app">Get the app</a>');
    expect(home).toContain('<section id="download"');
    expect(home).toContain('href="/support#connect" data-cta="connect_assistant"');
    for (const page of PAGES) expect(await readBuilt(page.file)).not.toContain('apps.apple.com');
  });

  it('builds each App Store button twice, one line each, for the container to keep one', async () => {
    const lines = (await readBuilt('index.html')).split('\n');
    expect(lines.filter((l) => l.includes('<!--store:link-->'))).toHaveLength(3);
    expect(lines.filter((l) => l.includes('<!--store:soon-->') && l.includes('Coming soon to the App Store'))).toHaveLength(2);
    expect(lines.filter((l) => l.includes('<!--store:soon-->') && l.includes('iPhone app'))).toHaveLength(1);
    for (const line of lines.filter((l) => l.includes('<!--store:link-->'))) expect(line).toContain('href="__APP_STORE_URL__"');
  });

  it('the legal pages come from Markdown, with the feature-use line (032-later L174)', async () => {
    const privacy = await readBuilt('privacy.html');
    expect(privacy.match(/<section class="legal-section">/g)).toHaveLength(9);
    expect(pageText(privacy)).toContain('Feature use: which parts of the app your family uses');
    expect((await readBuilt('terms.html')).match(/<section class="legal-section">/g)).toHaveLength(9);
  });

  it('spec 095: the price comes from PLAN_PRICE_USD, and the terms state the same one', async () => {
    expect(pageText(await readBuilt('index.html'))).toContain(`then ${planPrice()} a month for the whole family`);
    expect(planPrice(2.5)).toBe('$2.50');
    // The terms are written by hand (a legal text): changing the price means changing them too.
    expect(pageText(await readBuilt('terms.html'))).toContain(`then costs ${planPrice()} per family per month`);
  });

  it('marks the current page in the header', async () => {
    expect(await readBuilt('support.html')).toContain('<a class="nav-link" href="/support" aria-current="page">Support</a>');
    expect(await readBuilt('contact.html')).toContain('<a class="nav-link" href="/contact" aria-current="page">Contact</a>');
  });

  it('the contact form works without JavaScript too: the mailto address instead (edge case)', async () => {
    const contact = await readBuilt('contact.html');
    expect(contact).toContain('<form class="form" id="contact-form" novalidate hidden>');
    expect(/<noscript>([\s\S]*?)<\/noscript>/.exec(contact)?.[1]).toContain(
      'To send us a message, email <a class="inline-link" href="mailto:hello@ourcocon.com">hello@ourcocon.com</a>.',
    );
  });

  it('the stylesheet uses the design tokens, with no colour written by hand', async () => {
    const { readFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const { SITE_DIR } = await import('../build/build');
    const css = readFileSync(join(SITE_DIR, 'src/styles/site.css'), 'utf8');
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
    for (const file of ['index.html', 'support.html', 'contact.html', '404.html', 'legal.html']) {
      expect(readFileSync(join(SITE_DIR, 'src/pages', file), 'utf8')).not.toMatch(/style=|#[0-9a-f]{6}\b/i);
    }
  });
});
