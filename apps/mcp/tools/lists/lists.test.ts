import { describe, expect, it } from 'vitest';
import { ToolError } from '../../src/tools.js';
import { changedBody, checkedBody } from './lists.js';
import { keptPhoto } from './shared.js';

describe('changedBody (spec 111 FR-004)', () => {
  it('adds items to the only checklist, written like its items', () => {
    expect(changedBody('Trip\n\n- [ ] Passports\n- [x] Hotel\n\nNotes after', { append: ['Chargers'] })).toBe('Trip\n\n- [ ] Passports\n- [x] Hotel\n- [ ] Chargers\n\nNotes after');
  });

  it('adds items at the end when there is no checklist, or several', () => {
    expect(changedBody('', { append: ['Milk'] })).toBe('- [ ] Milk');
    expect(changedBody('Just a note', { append: ['Milk', 'Eggs'] })).toBe('Just a note\n- [ ] Milk\n- [ ] Eggs');
    expect(changedBody('- [ ] A\n\nText\n\n- [ ] B', { append: ['C'] })).toBe('- [ ] A\n\nText\n\n- [ ] B\n- [ ] C');
  });

  it('ticks and unticks by text: exact first, else the only item that contains it, accents and case ignored', () => {
    const body = '- [ ] Crème solaire\n- [ ] Passports\n- [x] Passport photos';
    expect(changedBody(body, { tick: ['creme SOLAIRE', 'passports'], untick: ['photos'] })).toBe('- [x] Crème solaire\n- [x] Passports\n- [ ] Passport photos');
    // Ticking what's ticked changes nothing.
    expect(changedBody('- [x] Done', { tick: ['Done'] })).toBe('- [x] Done');
  });

  it('says what to fix when an item is missing or several match', () => {
    expect(() => changedBody('- [ ] Passports\n- [ ] Passport photos', { tick: ['pass'] })).toThrow(ToolError);
    expect(() => changedBody('- [ ] Passports', { tick: ['towels'] })).toThrow('No checklist item “towels” in this list.');
  });

  it('replaces the whole note first, then applies the rest', () => {
    expect(changedBody('- [ ] Old', { body: '- [ ] New\r\n', append: ['Newer'] })).toBe('- [ ] New\n- [ ] Newer');
  });

  it('keeps notes within the app’s limit', () => {
    expect(() => checkedBody('x'.repeat(20_001))).toThrow('The note is too long: keep it under 20000 characters.');
    expect(checkedBody('| A | B |\n|---|---|\n| 1 | 2 |\n\n')).toBe('| A | B |\n|---|---|\n| 1 | 2 |');
  });
});

describe('keptPhoto (spec 111 FR-005)', () => {
  const b64 = (bytes: number[]) => Buffer.from(bytes).toString('base64');
  it('keeps a real JPEG', () => {
    expect(keptPhoto({ status: 'ok', type: 'image/jpeg', data: b64([0xff, 0xd8, 0xff, 0xe0, 1]) })).toEqual(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1]));
  });
  it('drops what only says it is a JPEG, other types and failures', () => {
    expect(keptPhoto({ status: 'ok', type: 'image/jpeg', data: b64([0x3c, 0x73, 0x76, 0x67]) })).toBeNull();
    expect(keptPhoto({ status: 'ok', type: 'image/png', data: b64([0xff, 0xd8, 0xff, 0xe0]) })).toBeNull();
    expect(keptPhoto({ status: 'failed' })).toBeNull();
    expect(keptPhoto(null)).toBeNull();
  });
  it('drops a photo bigger than the bucket takes', () => {
    const big = Buffer.alloc(5 * 1024 * 1024 + 1);
    big.set([0xff, 0xd8, 0xff]);
    expect(keptPhoto({ status: 'ok', type: 'image/jpeg', data: big.toString('base64') })).toBeNull();
  });
});
