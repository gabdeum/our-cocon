// Spec 100 FR-006 (design/ui/OC-MenuSettings.md › Kitchen & shopping): where the family shops and its
// cooking defaults, for the whole family (specs 021 and 027's settings, moved from Recipes and Groceries).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { render } from '../../test/render';
import { DEFAULT_FAMILY_SETTINGS, type FamilySettings } from '@cocon/schemas';
import { fakeTracker, flush } from '../../test/fakes';
import { KitchenSettings } from './KitchenSettings';
import { expectAccessible } from '../../test/axe';

afterEach(cleanup);

const settings: FamilySettings = { ...DEFAULT_FAMILY_SETTINGS, store_profile: 'eu', round_to_packs: true, has_scale: true, has_thermometer: false, keep_awake: true };

function setup(over: { settings?: FamilySettings; result?: 'saved' | 'failed'; readOnly?: boolean } = {}) {
  const onChange = vi.fn(async () => over.result ?? 'saved');
  const onBack = vi.fn();
  render(<KitchenSettings settings={over.settings ?? settings} onChange={onChange} onBack={onBack} tracker={fakeTracker()} readOnly={over.readOnly} />);
  return { onChange, onBack };
}

describe('Kitchen & shopping (OC-MenuSettings)', () => {
  it('reads like the screen: Whole family, Shopping with its example, then Cooking defaults', async () => {
    const { onBack } = setup();
    expect(screen.getByRole('heading', { name: 'Kitchen & shopping, whole family' })).toBeTruthy();
    expect(screen.getAllByRole('heading').map((h) => h.textContent)).toEqual(['Kitchen & shopping', 'Shopping', 'Cooking defaults']);
    expect(screen.getByRole('button', { name: 'Europe' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('Buy 2 × 20 cl')).toBeTruthy();
    expect(screen.getAllByRole('switch').map((s) => [s.getAttribute('aria-label'), s.getAttribute('aria-checked')])).toEqual([
      ['Round up to store sizes', 'true'],
      ['We have a kitchen scale', 'true'],
      ['We have a thermometer', 'false'],
      ['Keep screen on while cooking', 'true'],
    ]);
    for (const hint of ['Off: shows only what recipes need', 'Off: cups and spoons instead of grams', 'Off: hides temperature checks in steps', 'So it doesn’t lock with floury hands', 'Each recipe can still change these for itself.'])
      expect(screen.getByText(hint)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Back to Menu' }));
    expect(onBack).toHaveBeenCalledOnce();
    await expectAccessible();
  });

  it('every control saves for the family', async () => {
    const { onChange } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'US' }));
    await flush();
    expect(onChange).toHaveBeenLastCalledWith({ store_profile: 'us' });
    fireEvent.click(screen.getByRole('switch', { name: 'Round up to store sizes' }));
    await flush();
    expect(onChange).toHaveBeenLastCalledWith({ round_to_packs: false });
    fireEvent.click(screen.getByRole('switch', { name: 'We have a thermometer' }));
    await flush();
    expect(onChange).toHaveBeenLastCalledWith({ has_thermometer: true });
    fireEvent.click(screen.getByRole('switch', { name: 'Keep screen on while cooking' }));
    await flush();
    expect(onChange).toHaveBeenLastCalledWith({ keep_awake: false });
  });

  it('a failed save says so', async () => {
    setup({ result: 'failed' });
    fireEvent.click(screen.getByRole('switch', { name: 'We have a kitchen scale' }));
    await flush();
    expect(screen.getByText("Couldn't save. Try again.")).toBeTruthy();
  });

  it('offline: readable, nothing changes', () => {
    const { onChange } = setup({ readOnly: true });
    fireEvent.click(screen.getByRole('switch', { name: 'We have a kitchen scale' }));
    expect(onChange).not.toHaveBeenCalled();
  });
});
