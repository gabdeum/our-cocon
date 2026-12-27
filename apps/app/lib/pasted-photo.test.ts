import { describe, expect, it, vi } from 'vitest';
import { pastedImage } from './pasted-photo';

vi.mock('expo-clipboard', () => ({}));
vi.mock('expo-image-manipulator', () => ({ ImageManipulator: {}, SaveFormat: { JPEG: 'jpeg' } }));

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
