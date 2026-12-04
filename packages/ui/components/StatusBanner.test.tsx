import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { StatusBanner } from './StatusBanner';

afterEach(cleanup);

describe('StatusBanner', () => {
  it('is a live status with its trailing action', () => {
    const onAction = vi.fn();
    render(<StatusBanner message="Alex just changed this recipe" actionLabel="Reload" onAction={onAction} />);
    expect(screen.getByRole('status').textContent).toContain('Alex just changed this recipe');
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
    expect(onAction).toHaveBeenCalledOnce();
  });

  it('shows the offline tone without a button', () => {
    render(<StatusBanner tone="warn" message="You're offline." />);
    expect(screen.getByRole('status').textContent).toBe("You're offline.");
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('spec 095: the whole banner can be one button, named by its message', () => {
    const onPress = vi.fn();
    render(<StatusBanner tone="honey" message="Your free month ends on January 3." onPress={onPress} pressHint="Opens the subscription" />);
    fireEvent.click(screen.getByRole('button', { name: 'Your free month ends on January 3.' }));
    expect(onPress).toHaveBeenCalledOnce();
  });
});
