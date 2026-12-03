// Spec 090 FR-007: lists every [UPPER CASE] placeholder left in the built pages (design/ui/web-site.md
// § 1: [DATE], [COMPANY NAME], [30]…). `pnpm --dir apps/site check` prints them (CI shows each as a
// warning); `--strict` also fails while any remain (the Release workflow, before prod).
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSite } from './build';

export interface Placeholder {
  file: string;
  line: number;
  text: string;
}

const PLACEHOLDER = /\[[A-Z0-9][A-Z0-9 ]*\]/g;

export function findPlaceholders(dir: string): Placeholder[] {
  const found: Placeholder[] = [];
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.html')).sort()) {
    readFileSync(join(dir, file), 'utf8')
      .split('\n')
      .forEach((content, i) => {
        for (const m of content.matchAll(PLACEHOLDER)) found.push({ file, line: i + 1, text: m[0] });
      });
  }
  return found;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const strict = process.argv.includes('--strict');
  const github = process.argv.includes('--github');
  const found = findPlaceholders(await buildSite());
  for (const p of found) {
    const message = `${p.text} is still a placeholder (fill it in apps/site before the prod release)`;
    console.log(github ? `::${strict ? 'error' : 'warning'} title=Website placeholder::${p.file}:${p.line} ${message}` : `${p.file}:${p.line}  ${message}`);
  }
  if (found.length === 0) console.log('No placeholders left.');
  else if (strict) process.exit(1);
}
