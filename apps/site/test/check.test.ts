import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { findPlaceholders } from '../build/check';
import { builtSite } from './helpers';

// Spec 090 FR-007 and SC-003: every [UPPER CASE] placeholder left is listed (the Release fails on them).
describe('placeholder check', () => {
  it('lists each placeholder with its page and line, digits included', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cocon-check-'));
    writeFileSync(join(dir, 'a.html'), '<p>Run by [COMPANY NAME].</p>\n<p>Within [30] days, see [link](x) and [a].</p>\n');
    writeFileSync(join(dir, 'b.txt'), '[NOT HTML]');
    expect(findPlaceholders(dir)).toEqual([
      { file: 'a.html', line: 1, text: '[COMPANY NAME]' },
      { file: 'a.html', line: 2, text: '[30]' },
    ]);
  });

  it('finds every placeholder the UI doc names in today’s pages', async () => {
    const found = new Set(findPlaceholders(await builtSite()).map((p) => p.text));
    for (const p of ['[DATE]', '[COMPANY NAME]', '[ADDRESS]', '[REGION]', '[MINIMUM AGE]', '[FREE PERIOD]', '[PRICE]', '[FREE PERIOD AND PRICE]', '[COUNTRY]', '[30]', '[COMPANY NAME AND ADDRESS]']) {
      expect(found).toContain(p);
    }
  });
});
