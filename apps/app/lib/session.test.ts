import { describe, expect, it } from 'vitest';
import { gateCovers, gateRedirect, onboardingStep, openedPath, type AccountMember, type Family } from './session';

describe('gateRedirect', () => {
  it('sends signed-out people to sign in, except on public pages', () => {
    expect(gateRedirect('signedOut', ['(tabs)', 'settings'])).toBe('/welcome');
    expect(gateRedirect('signedOut', ['welcome'])).toBeNull();
    expect(gateRedirect('signedOut', ['join', '[token]'])).toBeNull();
    expect(gateRedirect('signedOut', ['auth', 'callback'])).toBeNull();
    expect(gateRedirect('signedOut', ['r', '[token]'])).toBeNull();
    expect(gateRedirect('signedOut', ['e', '[token]'])).toBeNull();
    expect(gateRedirect('signedOut', ['oauth', 'consent'])).toBeNull();
    expect(gateRedirect('signedOut', ['welcome', 'family'])).toBe('/welcome');
  });

  it('sends a signed-in person without a family to onboarding, unless they are joining (spec 084 US1)', () => {
    expect(gateRedirect('noFamily', ['(tabs)'])).toBe('/onboarding');
    expect(gateRedirect('noFamily', ['welcome'])).toBe('/onboarding');
    expect(gateRedirect('noFamily', ['welcome', 'family'])).toBe('/onboarding');
    expect(gateRedirect('noFamily', ['onboarding'])).toBeNull();
    expect(gateRedirect('noFamily', ['onboarding', 'about-you'])).toBeNull();
    expect(gateRedirect('noFamily', ['onboarding', 'name-cocon'])).toBeNull();
    expect(gateRedirect('noFamily', ['onboarding', 'join'])).toBeNull();
    // Welcome's language pill (FR-008).
    expect(gateRedirect('noFamily', ['settings', 'language'])).toBeNull();
    expect(gateRedirect('noFamily', ['settings', 'family'])).toBe('/onboarding');
    // Steps after the family is made need one.
    expect(gateRedirect('noFamily', ['onboarding', 'settings'])).toBe('/onboarding');
    expect(gateRedirect('noFamily', ['join', '[token]'])).toBeNull();
    expect(gateRedirect('noFamily', ['r', '[token]'])).toBeNull();
    expect(gateRedirect('noFamily', ['e', '[token]'])).toBeNull();
    // Spec 120: "Add to your cocon" remembers the list, then sets one up.
    expect(gateRedirect('noFamily', ['l', '[token]'])).toBeNull();
    expect(gateRedirect('noFamily', ['oauth', 'consent'])).toBeNull();
  });

  it('lands members on Home and keeps them out of the welcome and onboarding pages (US1)', () => {
    expect(gateRedirect('ready', ['welcome', 'family'])).toBe('/');
    expect(gateRedirect('ready', ['onboarding', 'about-you'])).toBe('/');
    expect(gateRedirect('ready', ['(tabs)', 'settings'])).toBeNull();
    expect(gateRedirect('ready', ['join', '[token]'])).toBeNull();
    expect(gateRedirect('ready', ['r', '[token]'])).toBeNull();
    expect(gateRedirect('ready', ['e', '[token]'])).toBeNull();
  });

  it('resumes a member who has not finished onboarding on their step (spec 084 US4)', () => {
    expect(gateRedirect('ready', ['(tabs)'], undefined, 'assistant')).toBe('/onboarding/assistant');
    expect(gateRedirect('ready', ['settings', 'family'], undefined, 'settings')).toBe('/onboarding/settings');
    expect(gateRedirect('ready', ['onboarding', 'name-cocon'], undefined, 'settings')).toBeNull();
    expect(gateRedirect('ready', ['join', '[token]'], undefined, 'about-you')).toBeNull();
  });

  it('waits while loading', () => {
    expect(gateRedirect('loading', ['(tabs)'])).toBeNull();
  });

  it('brings a link opened signed out back after signing in (spec 054 FR-002)', () => {
    expect(gateRedirect('signedOut', ['calendar', '[id]'], '/calendar/abc?date=2026-11-12')).toBe(`/welcome?next=${encodeURIComponent('/calendar/abc?date=2026-11-12')}`);
    expect(gateRedirect('signedOut', ['settings', 'notifications'], '/settings/notifications')).toBe('/welcome?next=%2Fsettings%2Fnotifications');
    expect(gateRedirect('signedOut', ['(tabs)'], '/')).toBe('/welcome');
    expect(gateRedirect('signedOut', ['welcome', 'family'], '/welcome/family')).toBe('/welcome');
    // Only the app's own paths.
    expect(gateRedirect('signedOut', ['(tabs)'], '//evil.example')).toBe('/welcome');
  });
});

describe('onboardingStep', () => {
  const me = (step: string | null, done: string | null) =>
    ({ onboarding_step: step, onboarding_completed_at: done }) as unknown as AccountMember;
  const ready = (m: AccountMember) => ({ status: 'ready' as const, userId: 'u', me: m, family: {} as Family, members: [] });
  it('is the saved step until onboarding is finished (FR-007)', () => {
    expect(onboardingStep(ready(me('plan', null)))).toBe('plan');
    expect(onboardingStep(ready(me(null, null)))).toBe('about-you');
    expect(onboardingStep(ready(me('invite', '2026-11-30T10:00:00Z')))).toBeNull();
    expect(onboardingStep({ status: 'noFamily', userId: 'u', suggestedName: '' })).toBeNull();
  });
});

describe('openedPath', () => {
  it("keeps the query but not the route's own segments", () => {
    expect(openedPath('/calendar/abc', ['calendar', '[id]'], { id: 'abc', date: '2026-11-12' })).toBe('/calendar/abc?date=2026-11-12');
    expect(openedPath('/recipes/abc/cook', ['recipes', '[id]', 'cook'], { id: 'abc', step: 's 1' })).toBe('/recipes/abc/cook?step=s+1');
    expect(openedPath('/recipes', ['(tabs)', 'recipes'], {})).toBe('/recipes');
  });
});

describe('gate cover (no flash of empty tabs before onboarding)', () => {
  it('hides the screen while a redirect is on its way', () => {
    expect(gateCovers('noFamily', ['(tabs)'], '/onboarding')).toBe(true);
  });
  it('hides an app page while the family loads, but not Welcome, Join or a shared link', () => {
    expect(gateCovers('loading', ['(tabs)'], null)).toBe(true);
    expect(gateCovers('loading', ['welcome'], null)).toBe(false);
    expect(gateCovers('loading', ['join', '[token]'], null)).toBe(false);
    expect(gateCovers('loading', ['r', '[token]'], null)).toBe(false);
  });
  it('shows the page once nothing is pending', () => {
    expect(gateCovers('ready', ['(tabs)'], null)).toBe(false);
    expect(gateCovers('noFamily', ['onboarding'], null)).toBe(false);
  });
});
