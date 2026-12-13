// Spec 085 Tracking and FR-009 through the step itself: the device is read once per run, "Looks
// good" saves in one call (a joiner never sends where the family shops) and counts what changed.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { fakeApi, fakeTracker, flush, gabriel, family, alex } from '../../test/fakes';
import { settingsDraft, startOnboardingRun } from './useOnboardingStep';

const push = vi.fn();
vi.mock('expo-router', () => ({ router: { push: (...a: unknown[]) => push(...a), back: vi.fn(), canGoBack: () => true, replace: vi.fn() } }));
vi.mock('@tanstack/react-query', async (real) => ({ ...(await real<typeof import('@tanstack/react-query')>()), useQueryClient: () => ({ invalidateQueries: vi.fn() }) }));
vi.mock('../../lib/language', () => ({ useLanguage: () => ({ setting: 'automatic', language: 'en', deviceLanguage: 'en', choose: vi.fn() }) }));
vi.mock('../../lib/family-settings', () => ({ useFamilySettings: () => ({ settings: { store_profile: 'eu' } }) }));
vi.mock('../../lib/device-defaults', async (real) => ({
  ...(await real<typeof import('../../lib/device-defaults')>()),
  detectDefaults: () => ({
    language: 'en',
    timeFormat: '24h',
    units: 'metric',
    weekStart: 'monday',
    storeProfile: 'eu',
    timeZone: 'Europe/Paris',
    detected: { language: true, timeFormat: true, units: true, weekStart: true, storeProfile: true },
  }),
}));
const flow = { kind: 'create' as 'create' | 'join', session: {} as Record<string, unknown> };
vi.mock('./useOnboardingFlow', () => ({
  useOnboardingFlow: () => ({ session: flow.session, kind: flow.kind, position: () => ({ n: 3, of: 6 }), back: vi.fn() }),
}));

const { SettingsStep } = await import('./SettingsStep');

afterEach(cleanup);
beforeEach(() => {
  startOnboardingRun(false);
  push.mockClear();
});

function setup(kind: 'create' | 'join') {
  const api = fakeApi();
  const tracker = fakeTracker();
  const me = kind === 'create' ? gabriel : alex;
  flow.kind = kind;
  flow.session = { state: { status: 'ready', me, family, members: [gabriel, alex] }, api, tracker, refresh: vi.fn() };
  render(<SettingsStep step={kind === 'create' ? 'settings' : 'join-settings'} />);
  return { api, tracker };
}

describe('SettingsStep (spec 085)', () => {
  it('sends what the device said once per run, then saves and counts the change', async () => {
    const { tracker } = setup('create');
    expect(tracker.track).toHaveBeenCalledWith('onboarding_defaults_detected', { language: 'en', time_format: '24h', units: 'metric', week_start: 'monday', store_profile: 'eu', platform: 'web' });
    cleanup();
    const again = setup('create');
    expect(again.tracker.track).not.toHaveBeenCalledWith('onboarding_defaults_detected', expect.anything());
    fireEvent.click(screen.getByRole('button', { name: '12-hour' }));
    fireEvent.click(screen.getByRole('button', { name: 'Looks good' }));
    await flush();
    expect(again.api.saveOnboardingSettings).toHaveBeenCalledWith({ timeFormat: '12h', weekStart: 'monday', units: 'metric', storeProfile: 'eu' });
    expect(again.tracker.track).toHaveBeenCalledWith('onboarding_default_changed', { field: 'time_format', from: '24h', to: '12h' });
    expect(push).toHaveBeenCalledWith('/onboarding/assistant');
    expect(settingsDraft.choice).toBeNull();
  });

  it("a joiner saves only their own settings and sees the owner's name", async () => {
    const { api } = setup('join');
    expect(screen.getByText(`${gabriel.display_name.split(' ')[0]} chose these for the whole family, so everyone's grocery list matches. Change them together in Settings.`)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Looks good' }));
    await flush();
    expect(api.saveOnboardingSettings).toHaveBeenCalledWith({ timeFormat: '24h', weekStart: 'monday', units: 'metric' });
    expect(push).toHaveBeenCalledWith('/onboarding/join-assistant');
  });
});
