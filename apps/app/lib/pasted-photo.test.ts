import { afterEach, describe, expect, it, vi } from 'vitest';
import { copiedAddresses, pastedImage, pastePhoto } from './pasted-photo';

vi.mock('expo-clipboard', () => ({}));
vi.mock('expo-image-manipulator', () => ({
  ImageManipulator: { manipulate: (uri: string) => ({ renderAsync: async () => ({ saveAsync: async () => ({ uri: `read ${uri}`, width: 800, height: 600 }) }) }) },
  SaveFormat: { JPEG: 'jpeg' },
}));
vi.mock('expo-image-picker', () => ({}));
vi.mock('expo-crypto', () => ({ randomUUID: () => 'x' }));

const data = (types: string[], ...files: File[]) => ({ types, files: files as unknown as FileList });
const png = new File(['x'], 'image.png', { type: 'image/png' });

describe('pastedImage (spec 113 FR-009)', () => {
  it('takes a copied picture, also with the HTML browsers add to it', () => {
    expect(pastedImage(data(['Files'], png))).toBe(png);
    expect(pastedImage(data(['text/html', 'Files'], png))).toBe(png);
  });
  it('leaves text to the field, even with a picture of it, and other files', () => {
    expect(pastedImage(data(['text/plain', 'text/html', 'Files'], png))).toBeNull();
    expect(pastedImage(data(['Files'], new File(['x'], 'a.pdf', { type: 'application/pdf' })))).toBeNull();
    expect(pastedImage(null)).toBeNull();
  });
});

describe('pastePhoto on the web (spec 113 FR-009)', () => {
  const copied = (content: Record<string, string>) =>
    vi.stubGlobal('navigator', { clipboard: { read: async () => [{ types: Object.keys(content), getType: async (t: string) => new Blob([content[t] ?? ''], { type: t }) }] } });
  const server = (photos: Record<string, string>) => {
    const invoke = vi.fn(async (_name: string, { body }: { body: { url: string } }) => ({
      data: photos[body.url] ? { status: 'ok', type: 'image/webp', data: photos[body.url] } : { status: 'failed' },
      error: null,
    }));
    return { client: { functions: { invoke } } as never, invoke };
  };
  afterEach(() => vi.unstubAllGlobals());

  it('takes the picture itself, whatever its type', async () => {
    copied({ 'text/html': '<img src="https://a.example/x.webp">', 'image/webp': 'x' });
    const { client, invoke } = server({});
    expect(await pastePhoto(client)).toMatchObject({ width: 800, height: 600 });
    expect(invoke).not.toHaveBeenCalled();
  });
  it('Safari on iPhone: only the picture’s address, fetched through our server', async () => {
    copied({ 'text/uri-list': 'https://food.example/soup.jpg' });
    expect(await pastePhoto(server({ 'https://food.example/soup.jpg': 'QUJD' }).client)).toMatchObject({ uri: 'read data:image/webp;base64,QUJD' });
  });
  it('a picture that is a link: the picture, not the page', async () => {
    copied({ 'text/uri-list': 'https://food.example/recipe', 'text/html': '<a href="https://food.example/recipe"><img src="https://food.example/soup.jpg"></a>' });
    const { client, invoke } = server({ 'https://food.example/soup.jpg': 'QUJD' });
    expect(await pastePhoto(client)).toMatchObject({ width: 800 });
    expect(invoke).toHaveBeenCalledTimes(1);
  });
  it('says apart a picture that can’t be had and no picture at all', async () => {
    copied({ 'text/uri-list': 'https://food.example/blocked.jpg' });
    expect(await pastePhoto(server({}).client)).toBe('unreadable');
    copied({ 'text/plain': 'two onions' });
    expect(await pastePhoto(server({}).client)).toBeNull();
  });
  it('keeps only https and picture data addresses', () => {
    expect(copiedAddresses('text/html', '<img src="http://a.example/x.jpg"><img src="/x.jpg"><img src="data:image/png;base64,AA">')).toEqual(['data:image/png;base64,AA']);
    expect(copiedAddresses('text/uri-list', '# note\r\nhttps://a.example/x.jpg')).toEqual(['https://a.example/x.jpg']);
  });
});
