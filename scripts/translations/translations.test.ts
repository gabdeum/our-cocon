// Spec 077: the translations editor's reading, writing and guards.
import { copyFileSync, mkdtempSync, readFileSync } from 'node:fs';
import type { IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { catalogFile, saveItem } from './catalog';
import { root, sources, themeOf } from './files';
import { allowed, allStrings, createTranslationsServer, saveString } from './server';
import { parse, replaceEntry } from './source';

const app = sources.find((s) => s.id === 'app') as (typeof sources)[number];
const copy = (path: string) => {
  const to = join(mkdtempSync(join(tmpdir(), 'translations-')), path.split('/').pop() ?? 'file.ts');
  copyFileSync(join(root, path), to);
  return to;
};
const changedLines = (a: string, b: string) => {
  const x = a.split('\n');
  const y = b.split('\n');
  return x.filter((line, i) => line !== y[i]).length;
};

describe('reading', () => {
  it('finds every string of the app, words and code, with its comment', () => {
    const entries = parse(readFileSync(join(root, app.files.en), 'utf8'));
    expect(entries.length).toBeGreaterThan(1700);
    expect(entries.find((e) => e.path === 'tabBar.home')).toMatchObject({ kind: 'text', value: 'Home' });
    expect(entries.find((e) => e.path === 'menu.today')).toMatchObject({ kind: 'code' });
    expect(entries.find((e) => e.path === 'months.0')).toMatchObject({ value: 'January' });
    expect(entries.find((e) => e.path === 'tabBar.label')?.note).toContain('TabBar.md');
  });

  it('FR-002: every top-level key of the app has a theme', () => {
    const tops = new Set(parse(readFileSync(join(root, app.files.en), 'utf8')).map((e) => e.path.split('.')[0] ?? ''));
    expect([...tops].filter((t) => !themeOf(app, t))).toEqual([]);
  });
});

describe('writing (FR-005)', () => {
  it('SC-001: one French string changes one line, apostrophes and accents included', () => {
    const file = copy(app.files.fr);
    const before = readFileSync(file, 'utf8');
    expect(replaceEntry(file, 'tabBar.home', 'L’accueil d’été')).toEqual({ ok: true });
    const after = readFileSync(file, 'utf8');
    expect(changedLines(before, after)).toBe(1);
    expect(parse(after).find((e) => e.path === 'tabBar.home')?.value).toBe('L’accueil d’été');
    expect(replaceEntry(file, 'tabBar.home', "it's")).toEqual({ ok: true });
    expect(parse(readFileSync(file, 'utf8')).find((e) => e.path === 'tabBar.home')?.value).toBe("it's");
  });

  it('changes a function', () => {
    const file = copy(app.files.fr);
    expect(replaceEntry(file, 'menu.today', '(n: number) => `${n} pour aujourd’hui`')).toEqual({ ok: true });
    expect(parse(readFileSync(file, 'utf8')).find((e) => e.path === 'menu.today')?.value).toBe('(n: number) => `${n} pour aujourd’hui`');
  });

  it('SC-002: refuses broken code, or a function with other arguments, and leaves the file as it was', () => {
    const file = copy(app.files.fr);
    const before = readFileSync(file, 'utf8');
    const broken = replaceEntry(file, 'menu.today', '(n: number) => `${n} pour');
    expect(broken.ok).toBe(false);
    expect(replaceEntry(file, 'menu.today', '() => "Aujourd’hui"')).toMatchObject({ ok: false, error: expect.stringContaining('1 argument') });
    expect(readFileSync(file, 'utf8')).toBe(before);
  });
});

describe('the catalog (FR-007 to FR-009)', () => {
  const lentils = {
    key: 'red_lentils_test',
    names: { en: { singular: 'Red lentils test', plural: 'Red lentils test' }, fr: { singular: 'Lentilles corail test', plural: 'Lentilles corail test' }, es: { singular: 'Lentejas rojas test', plural: 'Lentejas rojas test' } },
    aisle: 'dry_goods',
    packs: { eu: [{ size: 500, unit: 'g', label: '500 g bag', labels: { fr: 'sachet de 500 g', es: 'bolsa de 500 g' }, loose: false }] },
    whole_only: false,
    diet: [],
    source: 'Test.',
  };
  const temp = () => {
    const dir = mkdtempSync(join(tmpdir(), 'catalog-'));
    const to = join(dir, 'ingredients.json');
    copyFileSync(catalogFile, to);
    return to;
  };

  it('adds an item, then edits it, changing only its lines', () => {
    const file = temp();
    expect(saveItem(lentils, true, file)).toEqual({ ok: true });
    const before = readFileSync(file, 'utf8');
    expect(saveItem({ ...lentils, aisle: 'other' }, false, file)).toEqual({ ok: true });
    expect(changedLines(before, readFileSync(file, 'utf8'))).toBe(1);
  });

  it('refuses a bad size, a key that is taken or changed, and a name another item has', () => {
    const file = temp();
    const before = readFileSync(file, 'utf8');
    expect(saveItem({ ...lentils, sizes: { medium: 0 }, default_size: 'medium' }, true, file)).toMatchObject({ ok: false });
    expect(saveItem({ ...lentils, key: 'onion' }, true, file)).toMatchObject({ ok: false, errors: [{ path: 'key' }] });
    expect(saveItem({ ...lentils, key: 'not_there' }, false, file)).toMatchObject({ ok: false, errors: [{ path: 'key' }] });
    const taken = saveItem({ ...lentils, synonyms: { fr: ['oignon'] } }, true, file);
    expect(taken).toMatchObject({ ok: false, errors: [{ message: expect.stringContaining('onion') }] });
    expect(readFileSync(file, 'utf8')).toBe(before);
  });
});

describe('saving through the page (FR-005, SC-002)', () => {
  it('reads every language file of every source (FR-001)', () => {
    const { rows } = allStrings();
    for (const source of sources) expect(rows.some((r) => r.source === source.id)).toBe(true);
    expect(rows.filter((r) => r.values.fr === null || r.values.es === null)).toEqual([]);
  });

  it('refuses a value that no longer type checks, and puts the file back', () => {
    const file = join(root, app.files.fr);
    const before = readFileSync(file, 'utf8');
    expect(saveString('app', 'fr', 'menu.today', '(n: string) => n')).toMatchObject({ ok: false, error: expect.stringContaining('not assignable') });
    expect(readFileSync(file, 'utf8')).toBe(before);
  });

  it('never writes the English', () => {
    expect(saveString('app', 'en', 'tabBar.home', 'Start')).toMatchObject({ ok: false });
  });
});

describe('the server', () => {
  const req = (host: string, method = 'GET', origin?: string) => ({ headers: { host, origin }, method }) as unknown as IncomingMessage;

  it('answers this Mac only, and only this page may change files', () => {
    expect(allowed(req('localhost:4545'), 4545)).toBe(true);
    expect(allowed(req('evil.example:4545'), 4545)).toBe(false);
    expect(allowed(req('localhost:4545', 'POST', 'http://localhost:4545'), 4545)).toBe(true);
    expect(allowed(req('localhost:4545', 'POST', 'https://evil.example'), 4545)).toBe(false);
    expect(allowed(req('localhost:4545', 'POST'), 4545)).toBe(false);
  });

  it('listens on 127.0.0.1', async () => {
    const server = createTranslationsServer(0);
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    expect((server.address() as AddressInfo).address).toBe('127.0.0.1');
    await new Promise((r) => server.close(r));
  });
});
