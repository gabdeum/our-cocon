import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error: plain ESM script without types
import { functionSchema, generate } from './function-schemas.mjs';

describe('function schemas (spec 090)', () => {
  it('the copies in supabase/functions/_shared match packages/schemas', () => {
    for (const [file, content] of Object.entries(generate() as Record<string, string>)) {
      expect(readFileSync(join(__dirname, '..', file), 'utf8'), `${file} is stale: run node scripts/function-schemas.mjs`).toBe(content);
    }
  });

  it('pins zod and refuses any other import', () => {
    expect(functionSchema("import { z } from 'zod';\n", '4.6.7')).toContain("from 'npm:zod@4.6.7'");
    expect(functionSchema("import * as z from 'zod/mini';\n", '4.6.7')).toContain("from 'npm:zod@4.6.7/mini'");
    expect(functionSchema("import { a } from './movies';\n", '4.6.7'), 'another copied schema').toContain("from './movies.ts'");
    expect(() => functionSchema("import { a } from './calendar';\n", '4.6.7')).toThrow(/only zod/);
  });
});
