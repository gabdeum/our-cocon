// InviteQr (spec 086): the invite link as a QR code, an image with a label for screen readers.
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { InviteQr } from './InviteQr';

afterEach(cleanup);

describe('InviteQr', () => {
  it('draws the link as a labelled image', () => {
    const { container } = render(<InviteQr value="https://app.ourcocon.com/join/abc" label="QR code to scan in person" />);
    expect(screen.getByRole('img', { name: 'QR code to scan in person' })).toBeTruthy();
    expect(container.querySelectorAll('path').length).toBeGreaterThan(0);
  });
});
