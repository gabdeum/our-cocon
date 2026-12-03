// Spec 090: `pnpm --dir apps/site dev` builds the site and serves it on http://localhost:8090, as
// nginx does on the servers (clean URLs, the 404 page), with a config.js for local Supabase. The
// contact form posts to the local `contact` function (its mail shows in Mailpit, :54324).
// APP_STORE_URL=https://apps.apple.com/… shows the App Store buttons as links. Rebuild: restart it.
import { createServer } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { buildSite } from './build';
import { applyStoreLink, configJs } from './runtime';

const PORT = 8090;
const dir = await buildSite();
const appStoreUrl = process.env.APP_STORE_URL || null;
const config = configJs({ env: 'local', contactUrl: 'http://127.0.0.1:54321/functions/v1/contact' });
const types: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain',
  '.xml': 'application/xml',
};

createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  if (path === '/config.js') return void res.writeHead(200, { 'Content-Type': types['.js'] }).end(config);
  const candidates = path.endsWith('/') ? [`${path}index.html`] : [path, `${path}.html`];
  const file = candidates.map((c) => join(dir, c)).find((f) => f.startsWith(dir) && existsSync(f) && !f.endsWith('/'));
  const status = file ? 200 : 404;
  const served = file ?? join(dir, '404.html');
  const type = types[extname(served)] ?? 'application/octet-stream';
  const body = type.startsWith('text/html') ? applyStoreLink(readFileSync(served, 'utf8'), appStoreUrl) : readFileSync(served);
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' }).end(body);
}).listen(PORT, () => console.log(`Website: http://localhost:${PORT}`));
