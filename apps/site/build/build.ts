// Spec 090 FR-001: builds ourcocon.com into dist/ (or `outDir`): static HTML assembled from
// src/partials and src/pages, the legal pages rendered from content/*.md, one stylesheet (the
// generated tokens.css + site.css), two small scripts, the font and the icons. No client framework.
// `pnpm --dir apps/site build`. The container fills in per-environment values at start
// (infra/web/site/write-config.sh): the App Store link, noindex on staging, config.js, .well-known.
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { marked } from 'marked';
import { PLAN_PRICE_USD } from '@cocon/schemas/plan';

export const SITE_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
const REPO = join(SITE_DIR, '../..');
const src = (...p: string[]) => join(SITE_DIR, 'src', ...p);
const read = (path: string) => readFileSync(path, 'utf8');

type PageKey = 'home' | 'support' | 'contact' | 'privacy' | 'terms' | 'not_found';

interface Page {
  key: PageKey;
  file: string;
  path: string;
  title: string;
  description: string;
  /** A page in src/pages, or a legal page from content/<name>.md. */
  source: { page: string } | { legal: 'privacy' | 'terms'; heading: string };
  scripts?: string[];
}

export const PAGES: Page[] = [
  {
    key: 'home',
    file: 'index.html',
    path: '/',
    title: 'Our Cocon — Home',
    description: 'Family plans, reminders, recipes and the shopping list, in one simple app everyone at home can use. And you can ask any AI assistant to help.',
    source: { page: 'index.html' },
  },
  {
    key: 'support',
    file: 'support.html',
    path: '/support',
    title: 'Our Cocon — Support',
    description: 'Step-by-step help, answers to common questions, and a real person if you need one.',
    source: { page: 'support.html' },
  },
  {
    key: 'contact',
    file: 'contact.html',
    path: '/contact',
    title: 'Our Cocon — Contact',
    description: 'A question, an idea or something not working? A real person reads every message, usually within two working days.',
    source: { page: 'contact.html' },
    scripts: ['contact.js'],
  },
  {
    key: 'privacy',
    file: 'privacy.html',
    path: '/privacy',
    title: 'Our Cocon — Privacy policy',
    description: 'How Our Cocon keeps and uses your family’s information.',
    source: { legal: 'privacy', heading: 'Privacy policy' },
  },
  {
    key: 'terms',
    file: 'terms.html',
    path: '/terms',
    title: 'Our Cocon — Terms of service',
    description: 'The terms for using Our Cocon.',
    source: { legal: 'terms', heading: 'Terms of service' },
  },
  {
    key: 'not_found',
    file: '404.html',
    path: '/404',
    title: 'Our Cocon — Page not found',
    description: 'This page doesn’t exist, or it has moved.',
    source: { page: '404.html' },
  },
];

/** The monthly price as the pages write it, from `PLAN_PRICE_USD`: "$3", "$2.50". */
export const planPrice = (usd = PLAN_PRICE_USD) => `$${Number.isInteger(usd) ? usd : usd.toFixed(2)}`;

const hash = (content: string | Buffer) => createHash('sha256').update(content).digest('hex').slice(0, 10);

/** `{{> name}}` partials (nested), then `{{name}}` values. Throws on anything left unfilled. */
export function render(template: string, values: Record<string, string>): string {
  let out = template;
  for (let depth = 0; /\{\{> [\w-]+\}\}/.test(out); depth++) {
    if (depth > 5) throw new Error('Partials nest too deep');
    out = out.replace(/\{\{> ([\w-]+)\}\}/g, (_, name: string) => read(src('partials', `${name}.html`)).replace(/\n$/, ''));
  }
  out = out.replace(/\{\{([\w:.-]+)\}\}/g, (match, key: string) => {
    const value = values[key];
    if (value === undefined) throw new Error(`Nothing to fill ${match} with`);
    return value;
  });
  return out;
}

/** A legal page's Markdown: `updated` from its front matter, one <section> per `## ` heading. */
export function legal(markdown: string): { updated: string; body: string } {
  const match = /^---\nupdated: (.+)\n---\n/.exec(markdown);
  if (!match) throw new Error('A legal page starts with front matter: ---\\nupdated: …\\n---');
  const sections = markdown.slice(match[0].length).split(/^(?=## )/m).filter((s) => s.trim());
  const body = sections.map((s) => `  <section class="legal-section">\n${marked.parse(s, { async: false }).trim()}\n  </section>`).join('\n');
  return { updated: (match[1] ?? '').trim(), body };
}

type Hashes = Record<'hash:site.css' | 'hash:site.js' | 'hash:contact.js', string>;

/** Every page's HTML, by file name. Needs no bundler, so the jsdom tests can render pages too. */
export function renderPages(hashes: Hashes = { 'hash:site.css': 'dev', 'hash:site.js': 'dev', 'hash:contact.js': 'dev' }): Record<string, string> {
  const tokens = JSON.parse(read(join(REPO, 'design/system/tokens.json'))) as { color: { tokens: { name: string; value: string }[] } };
  const colors = Object.fromEntries(tokens.color.tokens.map((t) => [`color:${t.name}`, t.value]));
  const out: Record<string, string> = {};
  for (const page of PAGES) {
    const current = Object.fromEntries(PAGES.map((p) => [`current:${p.key}`, p.key === page.key ? ' aria-current="page"' : '']));
    let main: string;
    const values: Record<string, string> = { ...colors, ...hashes, ...current, price: planPrice() };
    if ('page' in page.source) main = read(src('pages', page.source.page));
    else {
      const { updated, body } = legal(read(join(SITE_DIR, 'content', `${page.source.legal}.md`)));
      main = render(read(src('pages/legal.html')), { heading: page.source.heading, updated, body, summary: read(src('partials', `${page.source.legal}-summary.html`)).replace(/\n$/, '') });
    }
    const head = render(read(src('partials/head.html')), {
      ...values,
      title: page.title,
      description: page.description,
      path: page.path,
      scripts: (page.scripts ?? []).map((s) => `<script defer src="/assets/${s}?v=${hashes[`hash:${s}` as keyof Hashes]}"></script>`).join('\n'),
    });
    const body = render(`<body data-page="${page.key}">\n{{> header}}\n${main.replace(/\n$/, '')}\n{{> footer}}\n</body>\n</html>\n`, values);
    out[page.file] = head + body;
  }
  return out;
}

export async function buildSite({ outDir = join(SITE_DIR, 'dist') }: { outDir?: string } = {}): Promise<string> {
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(join(outDir, 'assets'), { recursive: true });
  const write = (name: string, content: string | Buffer) => {
    mkdirSync(dirname(join(outDir, name)), { recursive: true });
    writeFileSync(join(outDir, name), content);
    return content;
  };

  const { build: esbuild, transform } = await import('esbuild');
  const css = (await transform(read(src('styles/tokens.css')) + read(src('styles/site.css')), { loader: 'css', minify: true })).code;
  const scripts: Record<string, string> = {};
  for (const [name, entry] of [['site.js', 'entry-site.ts'], ['contact.js', 'entry-contact.ts']] as const) {
    const result = await esbuild({ entryPoints: [src('scripts', entry)], bundle: true, minify: true, format: 'iife', target: 'es2020', write: false, legalComments: 'none' });
    const code = result.outputFiles[0]?.text;
    if (!code) throw new Error(`esbuild gave nothing for ${entry}`);
    scripts[name] = code;
    write(`assets/${name}`, code);
  }
  write('assets/site.css', css);
  const require = createRequire(join(SITE_DIR, 'package.json'));
  copyFileSync(require.resolve('@fontsource-variable/nunito/files/nunito-latin-wght-normal.woff2'), join(outDir, 'assets/nunito.woff2'));
  copyFileSync(join(REPO, 'design/brand/logo-mark.svg'), join(outDir, 'favicon.svg'));
  copyFileSync(join(REPO, 'design/brand/icon-1024.png'), join(outDir, 'apple-touch-icon.png'));
  copyFileSync(join(REPO, 'design/brand/icon-1024.png'), join(outDir, 'og.png'));
  write('robots.txt', 'User-agent: *\nAllow: /\n\nSitemap: https://ourcocon.com/sitemap.xml\n');
  write(
    'sitemap.xml',
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${PAGES.filter((p) => p.key !== 'not_found')
      .map((p) => `  <url><loc>https://ourcocon.com${p.path === '/' ? '/' : p.path}</loc></url>`)
      .join('\n')}\n</urlset>\n`,
  );

  const hashes: Hashes = { 'hash:site.css': hash(css), 'hash:site.js': hash(scripts['site.js'] ?? ''), 'hash:contact.js': hash(scripts['contact.js'] ?? '') };
  for (const [file, html] of Object.entries(renderPages(hashes))) write(file, html);
  return outDir;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await buildSite();
}
