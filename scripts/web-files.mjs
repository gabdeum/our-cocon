// Lists the web build's code, fonts and images in <dir>/files.json, for the service worker to save
// them all at once (apps/app/public/sw.js), so every screen opens offline, not only those visited.
// Run after `expo export -p web` (infra/docker/web.Dockerfile): node scripts/web-files.mjs <dir>
import { readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const dir = process.argv[2];
if (!dir) {
  console.error('usage: node scripts/web-files.mjs <export dir>');
  process.exit(1);
}

const walk = (path) => (statSync(path).isDirectory() ? readdirSync(path).flatMap((name) => walk(join(path, name))) : [path]);
const files = ['_expo', 'assets']
  .flatMap((top) => {
    try {
      return walk(join(dir, top));
    } catch {
      return [];
    }
  })
  .map((path) => encodeURI(`/${relative(dir, path).split(sep).join('/')}`))
  .sort();

writeFileSync(join(dir, 'files.json'), JSON.stringify(files));
