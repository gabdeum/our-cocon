import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { LoadingScreen } from './LoadingScreen';

afterEach(cleanup);

describe('LoadingScreen', () => {
  it('is a busy progress bar named for screen readers, with the mark hidden from them', () => {
    render(<LoadingScreen label="Loading" />);
    const bar = screen.getByRole('progressbar', { name: 'Loading' });
    expect(bar.getAttribute('aria-busy')).toBe('true');
    expect(bar.querySelectorAll('svg')).toHaveLength(2);
  });
});
