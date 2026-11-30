// CodeInput (spec 084): digit by digit, paste fills every box, a pasted link goes to the screen
// first; and the round ColorSwatch, whose taken colours can't be picked.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { CodeInput } from './CodeInput';
import { ColorSwatch } from './ColorSwatch';

afterEach(cleanup);

const digitLabel = (n: number) => `Digit ${n}`;

describe('CodeInput', () => {
  it('adds a typed digit after the ones before it', () => {
    const onChange = vi.fn();
    render(<CodeInput label="Invite code" value="48" onChange={onChange} digitLabel={digitLabel} />);
    fireEvent.change(screen.getByLabelText('Digit 3'), { target: { value: '2' } });
    expect(onChange).toHaveBeenCalledWith('482');
  });

  it('ignores letters', () => {
    const onChange = vi.fn();
    render(<CodeInput label="Invite code" value="" onChange={onChange} digitLabel={digitLabel} />);
    fireEvent.change(screen.getByLabelText('Digit 1'), { target: { value: 'a' } });
    expect(onChange).not.toHaveBeenCalled();
  });

  it('fills every box from a pasted code', () => {
    const onChange = vi.fn();
    render(<CodeInput label="Invite code" value="" onChange={onChange} digitLabel={digitLabel} />);
    fireEvent.change(screen.getByLabelText('Digit 1'), { target: { value: '482 917' } });
    expect(onChange).toHaveBeenCalledWith('482917');
  });

  it('lets the screen take a pasted link', () => {
    const onChange = vi.fn();
    const onPaste = vi.fn(() => true);
    render(<CodeInput label="Invite code" value="" onChange={onChange} onPaste={onPaste} digitLabel={digitLabel} />);
    fireEvent.change(screen.getByLabelText('Digit 1'), { target: { value: 'https://app.ourcocon.com/join/abc' } });
    expect(onPaste).toHaveBeenCalledWith('https://app.ourcocon.com/join/abc');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('shows the warning in place of the hint', () => {
    render(<CodeInput label="Invite code" value="123456" onChange={() => undefined} digitLabel={digitLabel} hint="Pasting the whole link works too." warning="This invite has expired." />);
    expect(screen.getByRole('alert').textContent).toContain('This invite has expired.');
    expect(screen.queryByText('Pasting the whole link works too.')).toBeNull();
    expect(screen.getByLabelText('Digit 1').getAttribute('aria-invalid')).toBe('true');
  });
});

describe('ColorSwatch round', () => {
  it('names each colour under it and keeps taken ones unpickable', () => {
    const onSelect = vi.fn();
    render(
      <ColorSwatch
        variant="round"
        label="Your colour"
        onSelect={onSelect}
        options={[
          { color: 'honey', state: 'taken', initial: 'G', caption: 'Gabriel', accessibilityLabel: 'Honey, taken by Gabriel' },
          { color: 'rose', state: 'selected', caption: 'Rose', accessibilityLabel: 'Rose' },
          { color: 'sky', state: 'free', caption: 'Sky', accessibilityLabel: 'Sky' },
        ]}
      />,
    );
    const taken = screen.getByRole('radio', { name: 'Honey, taken by Gabriel' });
    expect(taken.getAttribute('aria-disabled')).toBe('true');
    expect(taken.textContent).toContain('Gabriel');
    fireEvent.click(taken);
    expect(onSelect).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('radio', { name: 'Sky' }));
    expect(onSelect).toHaveBeenCalledWith('sky');
    expect(screen.getByRole('radio', { name: 'Rose' }).getAttribute('aria-checked')).toBe('true');
  });
});
