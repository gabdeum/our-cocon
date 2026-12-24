// `pnpm translations` (spec 077): every string in every language, and the ingredient catalog, on a
// page on this Mac. Edits are written straight into the repo's files; nothing is committed.
import { execFile, spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { join } from 'node:path';
import { DietFlag, StoreProfile } from '../../packages/schemas/catalog';
import { Aisle } from '../../packages/schemas/groceries';
import { SizeWord, Unit } from '../../packages/schemas/recipes';
import { keyFor, loadCatalog, saveItem } from './catalog';
import { languages, root, sources, themeOf, typeErrors, type Lang } from './files';
import { THEMES } from './themes';
import { parse, replaceEntry } from './source';

export const PORT = 4545;
export const HOST = '127.0.0.1';

/** Every string, one row per key, with each language's value side by side (FR-003). */
export function allStrings() {
  const rows = sources.flatMap((source) => {
    const byLang = Object.fromEntries(languages.map((l) => [l, new Map(parse(readFileSync(join(root, source.files[l]), 'utf8')).map((e) => [e.path, e]))])) as Record<Lang, Map<string, ReturnType<typeof parse>[number]>>;
    return [...byLang.en.values()].map((en) => ({
      source: source.id,
      sourceLabel: source.label,
      path: en.path,
      theme: themeOf(source, en.path) ?? 'General',
      note: en.note,
      kind: en.kind,
      values: Object.fromEntries(languages.map((l) => [l, byLang[l].get(en.path)?.value ?? null])),
    }));
  });
  return { languages, themes: [...Object.keys(THEMES)], rows };
}

/** Saves one value, refused (file put back) when it no longer parses or type checks (FR-005). */
export function saveString(sourceId: string, lang: Lang, path: string, value: string) {
  const source = sources.find((s) => s.id === sourceId);
  if (!source || lang === 'en') return { ok: false as const, error: 'English is the source: change it in the code, with its design.' };
  const file = join(root, source.files[lang]);
  const before = readFileSync(file, 'utf8');
  const saved = replaceEntry(file, path, value);
  if (!saved.ok) return saved;
  const errors = typeErrors(file);
  if (errors.length) {
    writeFileSync(file, before);
    return { ok: false as const, error: errors[0] as string };
  }
  return { ok: true as const };
}

const json = (res: ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
};

const body = (req: IncomingMessage) =>
  new Promise<unknown>((resolve, reject) => {
    let text = '';
    req.on('data', (chunk) => (text += chunk));
    req.on('end', () => {
      try {
        resolve(JSON.parse(text || '{}'));
      } catch (e) {
        reject(e);
      }
    });
  });

/** Only this page, on this Mac: another site in the browser can't call it (DNS rebinding, CSRF). */
export function allowed(req: IncomingMessage, port: number): boolean {
  const hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
  if (!hosts.includes(req.headers.host ?? '')) return false;
  const origin = req.headers.origin;
  return req.method === 'GET' || (origin !== undefined && hosts.some((h) => origin === `http://${h}`));
}

const buildCatalog = () =>
  new Promise<{ ok: boolean; output: string }>((resolve) => {
    execFile('pnpm', ['run', 'catalog'], { cwd: root }, (error, stdout, stderr) => resolve({ ok: !error, output: `${stdout}${stderr}`.trim() }));
  });

export function createTranslationsServer(port = PORT): Server {
  const page = readFileSync(join(root, 'scripts/translations/page.html'), 'utf8');
  return createServer((req, res) => {
    void (async () => {
      if (!allowed(req, port)) return json(res, 403, { error: 'Open the page at http://localhost:' + port });
      const url = new URL(req.url ?? '/', `http://localhost:${port}`);
      if (req.method === 'GET' && url.pathname === '/') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        return res.end(page);
      }
      if (req.method === 'GET' && url.pathname === '/api/strings') return json(res, 200, allStrings());
      if (req.method === 'POST' && url.pathname === '/api/strings') {
        const { source, lang, path, value } = (await body(req)) as { source: string; lang: Lang; path: string; value: string };
        return json(res, 200, saveString(source, lang, path, String(value)));
      }
      if (req.method === 'GET' && url.pathname === '/api/catalog') {
        return json(res, 200, { ...loadCatalog(), choices: { aisles: Aisle.options, units: Unit.options, sizes: SizeWord.options, diet: DietFlag.options, profiles: StoreProfile.options } });
      }
      if (req.method === 'GET' && url.pathname === '/api/catalog/key') return json(res, 200, { key: keyFor(url.searchParams.get('name') ?? '') });
      if (req.method === 'POST' && url.pathname === '/api/catalog') {
        const { item, isNew } = (await body(req)) as { item: { key: string }; isNew: boolean };
        return json(res, 200, saveItem(item, isNew));
      }
      if (req.method === 'POST' && url.pathname === '/api/catalog/build') return json(res, 200, await buildCatalog());
      json(res, 404, { error: 'Not found' });
    })().catch((e: unknown) => json(res, 500, { error: e instanceof Error ? e.message : String(e) }));
  });
}

// `pnpm translations`: start, then open the page.
if (import.meta.url === `file://${process.argv[1]}`) {
  const server = createTranslationsServer();
  server.on('error', (e: NodeJS.ErrnoException) => {
    console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is in use: is another \`pnpm translations\` open? Close it and try again.` : e.message);
    process.exit(1);
  });
  server.listen(PORT, HOST, () => {
    const url = `http://127.0.0.1:${PORT}`;
    console.log(`Translations: ${url} (Ctrl+C to stop)`);
    spawn('open', [url], { stdio: 'ignore', detached: true }).unref();
  });
}
