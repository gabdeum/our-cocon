// Spec 082 FR-013 (OC-CheckinDone) and the expired link (§ Warnings and errors).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { render } from '../../test/render';
import { expectAccessible } from '../../test/axe';
import { CheckinClosed, CheckinDone } from './CheckinEnd';

afterEach(cleanup);

describe('CheckinDone', () => {
  it('thanks, "+1 month free" without a date yet, the next check-in, and Back to home', async () => {
    const onHome = vi.fn();
    render(<CheckinDone onHome={onHome} />);
    expect(screen.getByRole('heading', { name: 'Thanks, that really helps' })).toBeTruthy();
    expect(screen.getByText('Your answers go straight into what we build next for your family.')).toBeTruthy();
    expect(screen.getByText('+1 month free')).toBeTruthy();
    expect(screen.getByText('Next check-in in about 2 weeks.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Back to home' }));
    expect(onHome).toHaveBeenCalled();
    await expectAccessible(document.body);
  });

  it('spec 095 FR-016: once the plan has loaded, the date the free time now runs until', () => {
    render(<CheckinDone onHome={vi.fn()} freeUntil="April 4" />);
    expect(screen.getByText('Your free time now runs until April 4.')).toBeTruthy();
  });
});

describe('CheckinClosed', () => {
  it('an expired check-in says so, with Back to home', () => {
    render(<CheckinClosed onHome={vi.fn()} />);
    expect(screen.getByRole('heading', { name: 'This check-in has closed. Your next one comes in about 2 weeks.' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Back to home' })).toBeTruthy();
  });
});
