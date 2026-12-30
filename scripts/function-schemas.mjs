// Spec 090: Edge Functions can't import packages/ (only supabase/functions ships to the server), so
// the schemas a function needs are copied from packages/schemas, zod pinned to the locked version.
// `node scripts/function-schemas.mjs` writes the copies; `--check` fails if one is stale (a test
// runs it too, so a schema is never written twice by hand).
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

/** Source in packages/schemas → copy in supabase/functions/_shared. Sources may import only zod and each other. */
export const FUNCTION_SCHEMAS = { 'contact.ts': 'contact.ts', 'gifts.ts': 'gifts.ts', 'movies.ts': 'movies.ts', 'list-sources.ts': 'list-sources.ts', 'notes.ts': 'notes.ts', 'search.ts': 'search.ts', 'lists.ts': 'lists.ts', 'shared-edit.ts': 'shared-edit.ts' };

export function zodVersion() {
  const require = createRequire(join(root, 'packages/schemas/package.json'));
  return JSON.parse(readFileSync(require.resolve('zod/package.json'), 'utf8')).version;
}

export function functionSchema(source, version) {
  const imports = [...source.matchAll(/from '([^']+)'/g)].map((m) => m[1]);
  // Another copied schema: Deno needs its extension.
  const sibling = (name) => name.startsWith('./') && `${name.slice(2)}.ts` in FUNCTION_SCHEMAS;
  const other = imports.filter((name) => name !== 'zod' && name !== 'zod/mini' && !sibling(name));
  if (other.length > 0) throw new Error(`A function schema may import only zod, not ${other.join(', ')}`);
  const header =
    '// Generated from packages/schemas by `node scripts/function-schemas.mjs` (spec 090). Do not edit by hand.\n';
  return header + source
    .replaceAll(/from 'zod(\/mini)?'/g, (_, mini = '') => `from 'npm:zod@${version}${mini}'`)
    .replaceAll(/from '(\.\/[^']+)'/g, (_, name) => `from '${name}.ts'`);
}

export function generate() {
  const version = zodVersion();
  return Object.fromEntries(
    Object.entries(FUNCTION_SCHEMAS).map(([from, to]) => [
      `supabase/functions/_shared/${to}`,
      functionSchema(readFileSync(join(root, 'packages/schemas', from), 'utf8'), version),
    ]),
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes('--check');
  const stale = [];
  for (const [file, content] of Object.entries(generate())) {
    const path = join(root, file);
    if (existsSync(path) && readFileSync(path, 'utf8') === content) continue;
    if (check) stale.push(file);
    else writeFileSync(path, content);
  }
  if (stale.length > 0) {
    process.stderr.write(`Out of date with packages/schemas: ${stale.join(', ')}\nRun \`node scripts/function-schemas.mjs\` and commit the result.\n`);
    process.exit(1);
  }
}
