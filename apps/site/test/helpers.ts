import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildSite, renderPages, SITE_DIR } from '../build/build';

let built: Promise<string> | undefined;
/** One build per test file, in a temp folder. */
export const builtSite = () => (built ??= buildSite({ outDir: mkdtempSync(join(tmpdir(), 'cocon-site-')) }));
export const readBuilt = async (file: string) => readFileSync(join(await builtSite(), file), 'utf8');
/** A page's HTML without bundling the assets (for jsdom tests, where esbuild can't run). */
export const renderedPage = (file: string) => must(renderPages()[file], file);

/** The value, or a failed test saying what was missing. */
export function must<T>(value: T | null | undefined, what = 'value'): T {
  if (value === null || value === undefined) throw new Error(`Missing ${what}`);
  return value;
}

const entities: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': ' ' };
const decode = (s: string) => s.replace(/&[a-z#0-9]+;/g, (e) => entities[e] ?? e);

/** The visible text runs of some HTML (between tags), decoded, whitespace collapsed. */
export function textRuns(html: string): string[] {
  return html
    .replace(/<script[\s\S]*?<\/script>/g, ' ')
    .replace(/<style[\s\S]*?<\/style>/g, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/g, ' ')
    .split(/<[^>]+>/)
    .map((s) => decode(s).replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

/** A page's text as one string, for "contains" checks. */
export const pageText = (html: string) => textRuns(html).join(' ');

/** The text of a design screen (design/screens/<name>.dc.html), without its imports or preview code. */
export function designRuns(name: string): string[] {
  const html = readFileSync(join(SITE_DIR, '../../design/screens', `${name}.dc.html`), 'utf8');
  const body = /<x-dc>([\s\S]*)<\/x-dc>/.exec(html)?.[1] ?? '';
  return textRuns(body.replace(/<helmet>[\s\S]*?<\/helmet>/, '').replace(/<dc-import[^>]*><\/dc-import>/g, ''));
}
