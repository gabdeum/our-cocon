// ScopeTag (spec 100 FR-002): who a settings page changes, heard with the title rather than on its own.
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { ScopeTag } from './ScopeTag';
import { TopBar } from './TopBar';

afterEach(cleanup);

describe('ScopeTag', () => {
  it('shows its words, hidden from screen readers', () => {
    render(<ScopeTag scope="you" label="Just for you" />);
    const tag = screen.getByTestId('scope-you');
    expect(tag.textContent).toBe('Just for you');
    expect(tag.getAttribute('aria-hidden')).toBe('true');
  });

  it('is read as part of the heading through the TopBar title label', () => {
    render(<TopBar title="Notifications" titleLabel="Notifications, just for you" />);
    expect(screen.getByRole('heading', { name: 'Notifications, just for you' }).textContent).toBe('Notifications');
  });
});
