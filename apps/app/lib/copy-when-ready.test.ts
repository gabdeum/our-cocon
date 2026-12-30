// Spec 115 FR-001: Copy link makes the link first, and Safari must still allow the copy.
import { afterEach, expect, it, vi } from 'vitest';
import { copyWhenReady } from './copy-when-ready';

class Item {
  constructor(readonly data: Record<string, Promise<Blob>>) {}
}
afterEach(() => vi.unstubAllGlobals());

it('a text at hand is copied the usual way', async () => {
  const copy = vi.fn(async () => true);
  await copyWhenReady('a', copy);
  expect(copy).toHaveBeenCalledWith('a');
});

it('one on its way is given to the clipboard within the tap', async () => {
  const written: string[] = [];
  const write = vi.fn(async (items: Item[]) => {
    for (const i of items) written.push(await (await i.data['text/plain'])?.text() ?? '');
  });
  vi.stubGlobal('ClipboardItem', Item);
  vi.stubGlobal('navigator', { clipboard: { write } });
  const copy = vi.fn(async () => true);
  let ready: (t: string) => void = () => undefined;
  const done = copyWhenReady(new Promise((r) => (ready = r)), copy);
  expect(write).toHaveBeenCalledOnce();
  ready('later');
  await done;
  expect(written).toEqual(['later']);
  expect(copy).not.toHaveBeenCalled();
});

it('a browser that refuses gets it once it’s there; a link that wasn’t made copies nothing', async () => {
  vi.stubGlobal('ClipboardItem', Item);
  vi.stubGlobal('navigator', { clipboard: { write: vi.fn().mockRejectedValue(new Error('no')) } });
  const copy = vi.fn(async () => true);
  await copyWhenReady(Promise.resolve('later'), copy);
  expect(copy).toHaveBeenCalledWith('later');
  copy.mockClear();
  await expect(copyWhenReady(Promise.reject(new Error('not made')), copy)).rejects.toThrow('not made');
  expect(copy).not.toHaveBeenCalled();
});
