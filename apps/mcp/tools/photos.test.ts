import { describe, expect, it } from 'vitest';
import { keptPhoto } from './photos.js';

describe('keptPhoto (specs 111 FR-005, 023 FR-007)', () => {
  const b64 = (bytes: number[]) => Buffer.from(bytes).toString('base64');
  const webp = [...Buffer.from('RIFF0000WEBPVP8 ')];
  it('keeps a real JPEG or WebP', () => {
    expect(keptPhoto({ status: 'ok', type: 'image/jpeg', data: b64([0xff, 0xd8, 0xff, 0xe0, 1]) })).toEqual({ bytes: new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1]), type: 'image/jpeg' });
    expect(keptPhoto({ status: 'ok', type: 'image/webp', data: b64(webp) })?.type).toBe('image/webp');
  });
  it('drops what only says it is a photo, other types and failures', () => {
    expect(keptPhoto({ status: 'ok', type: 'image/jpeg', data: b64([0x3c, 0x73, 0x76, 0x67]) })).toBeNull();
    expect(keptPhoto({ status: 'ok', type: 'image/webp', data: b64([0xff, 0xd8, 0xff, 0xe0]) })).toBeNull();
    expect(keptPhoto({ status: 'ok', type: 'image/png', data: b64([0xff, 0xd8, 0xff, 0xe0]) })).toBeNull();
    expect(keptPhoto({ status: 'failed' })).toBeNull();
    expect(keptPhoto(null)).toBeNull();
  });
  it('drops a photo bigger than the buckets take', () => {
    const big = Buffer.alloc(5 * 1024 * 1024 + 1);
    big.set([0xff, 0xd8, 0xff]);
    expect(keptPhoto({ status: 'ok', type: 'image/jpeg', data: big.toString('base64') })).toBeNull();
  });
});
