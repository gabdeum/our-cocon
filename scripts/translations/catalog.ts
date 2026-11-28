// Spec 077 FR-006 to FR-010: the ingredient catalog, edited item by item. Every save validates the
// whole file with `CatalogFile`; the file keeps its order and format, so `git diff` shows the change.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CatalogFile } from '../../packages/schemas/catalog';
import { root } from './files';

export const catalogFile = join(root, 'data/catalog/ingredients.json');

type Item = { key: string } & Record<string, unknown>;
interface File {
  version: number;
  ingredients: Item[];
}

export const loadCatalog = (path = catalogFile): File => JSON.parse(readFileSync(path, 'utf8')) as File;

/** "Red lentils" → "red_lentils" (FR-008). */
export const keyFor = (name: string) =>
  name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 60);

export type SaveResult = { ok: true } | { ok: false; errors: { path: string; message: string }[] };

/**
 * Saves one item: `isNew` adds it (its key must be free), otherwise it replaces the item with that
 * key, which never changes. Nothing is written unless the whole file is valid.
 */
export function saveItem(item: Item, isNew: boolean, path = catalogFile): SaveResult {
  const file = loadCatalog(path);
  const at = file.ingredients.findIndex((i) => i.key === item.key);
  if (isNew && at >= 0) return { ok: false, errors: [{ path: 'key', message: `“${item.key}” is already an item. Pick another key.` }] };
  if (!isNew && at < 0) return { ok: false, errors: [{ path: 'key', message: 'Keys never change: to rename an item, add a synonym.' }] };
  const ingredients = [...file.ingredients];
  if (isNew) ingredients.push(item);
  else ingredients[at] = item;
  const next = { ...file, ingredients };
  const parsed = CatalogFile.safeParse(next);
  if (!parsed.success) {
    const index = isNew ? ingredients.length - 1 : at;
    return {
      ok: false,
      errors: (() => {
        const all = parsed.error.issues.map((i) => ({ at: i.path[1], path: i.path.slice(2).join('.') || 'item', message: i.message }));
        // Problems in this item, and names it shares with another one (reported on either); every problem when none is.
        const mine = all.filter((i) => i.at === index || new RegExp(`(both|and) ${item.key}( |$)`).test(i.message));
        return (mine.length ? mine : all).map(({ path, message }) => ({ path, message }));
      })(),
    };
  }
  writeFileSync(path, `${JSON.stringify(next, null, 2)}\n`);
  return { ok: true };
}
