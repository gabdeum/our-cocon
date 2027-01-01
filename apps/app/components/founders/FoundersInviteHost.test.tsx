// Spec 080 FR-005 to FR-007 and SC-002: the Founders' circle invite on an app open, after the
// household's 7th day, never in cooking mode, at most once per open; join, full, failure and "Not now".
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { ToastProvider } from '../../lib/toast';
import type { Family } from '../../lib/session';
import { fakeApi, fakeTracker, family as baseFamily, flush, gabriel } from '../../test/fakes';
import { expectAccessible } from '../../test/axe';
import { FoundersInviteHost } from './FoundersInviteHost';

const route = { pathname: '/', segments: ['(tabs)'] as string[] };
vi.mock('expo-router', () => ({ usePathname: () => route.pathname, useSegments: () => route.segments }));

const session = {
  family: baseFamily as Family,
  api: fakeApi(),
  tracker: fakeTracker(),
  refresh: vi.fn(() => Promise.resolve()),
  review: false,
};
vi.mock('../../lib/session', () => ({
  useSession: () => ({
    state: { status: 'ready', userId: gabriel.user_id, me: gabriel, family: session.family, members: [gabriel] },
    api: session.api,
    tracker: session.tracker,
    refresh: session.refresh,
    review: session.review,
  }),
}));

// Signed up on October 1st (the fake family); today is November 30th.
const NOW = new Date('2026-11-30T09:00:00Z');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  route.pathname = '/';
  route.segments = ['(tabs)'];
  session.family = { ...baseFamily };
  session.review = false;
  session.api = fakeApi();
  session.tracker = fakeTracker();
  session.refresh = vi.fn(() => Promise.resolve());
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function setup(props: { waiting?: boolean } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <ToastProvider>{children}</ToastProvider>
    </QueryClientProvider>
  );
  const view = render(<FoundersInviteHost {...props} />, { wrapper });
  return { ...view, client };
}

const sheet = () => screen.queryByRole('dialog', { name: "Join the Founders' circle" });
/** Waits for the sheet: places left comes from a query, which can take more than one tick. */
const opened = () => screen.findByRole('dialog', { name: "Join the Founders' circle" });

describe('when the invite shows (FR-005)', () => {
  it('opens on an app open after day 7, with the places left and the copy', async () => {
    setup();
    const dialog = await opened();
    const s = within(dialog);
    expect(s.getByText('37 of 100 places left')).toBeTruthy();
    expect(s.getByText('Help shape Cocon for families like yours, and stay free for longer.')).toBeTruthy();
    for (const text of [
      'A 2-minute check-in every 2 weeks',
      'Right in the app, about what you use',
      '+1 month free for each one',
      'On top of your first free month',
      'Your ideas, built first',
      'Skip a check-in anytime, no penalty',
    ])
      expect(s.getByText(text)).toBeTruthy();
    expect(s.getByRole('button', { name: 'Join the circle' })).toBeTruthy();
    expect(s.getByRole('button', { name: 'Not now' })).toBeTruthy();
    expect(session.tracker.track).toHaveBeenCalledWith('founders_invite_shown', { places_left: 37, source: 'app_open' });
    // The sheet itself (react-native-web's Modal wraps it in an unnamed dialog of its own).
    await expectAccessible(dialog);
  });

  it('waits until the 7th day since sign-up', async () => {
    session.family = { ...baseFamily, created_at: '2026-11-24T10:00:00Z' };
    setup();
    await flush();
    expect(sheet()).toBeNull();
    expect(session.api.foundersPlacesLeft).not.toHaveBeenCalled();
  });

  it('never for a founder, or a household that left', async () => {
    session.family = { ...baseFamily, founders_joined_at: '2026-11-01T10:00:00Z', founders_left_at: '2026-11-20T10:00:00Z' };
    setup();
    await flush();
    expect(sheet()).toBeNull();
  });

  it('never again after a "Not now" (SC-002)', async () => {
    session.family = { ...baseFamily, founders_invite_dismissals: 1 };
    setup();
    await flush();
    expect(sheet()).toBeNull();
  });

  it('never for a review account, put back as new every night (spec 093)', async () => {
    session.review = true;
    setup();
    await flush();
    expect(sheet()).toBeNull();
    expect(session.api.foundersPlacesLeft).not.toHaveBeenCalled();
  });

  it('never once the circle is full', async () => {
    session.api = fakeApi({ foundersPlacesLeft: vi.fn().mockResolvedValue({ ok: true, data: 0 }) });
    setup();
    await flush();
    expect(sheet()).toBeNull();
    expect(session.tracker.track).not.toHaveBeenCalledWith('founders_invite_shown', expect.anything());
  });

  it('never during cooking mode: it waits until cooking is left', async () => {
    route.pathname = '/recipes/r1/cook';
    route.segments = ['recipes', '[id]', 'cook'];
    const { rerender } = setup();
    await flush();
    expect(sheet()).toBeNull();
    route.pathname = '/recipes/r1';
    route.segments = ['recipes', '[id]'];
    rerender(<FoundersInviteHost />);
    expect(await opened()).toBeTruthy();
  });

  it('waits while the travel sheet is up', async () => {
    const { rerender } = setup({ waiting: true });
    await flush();
    expect(sheet()).toBeNull();
    rerender(<FoundersInviteHost waiting={false} />);
    expect(await opened()).toBeTruthy();
  });

  it('at most once per app open', async () => {
    const { rerender } = setup();
    await opened();
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
    await flush();
    expect(sheet()).toBeNull();
    // Even if the "Not now" wasn't saved (offline), this open already showed it.
    rerender(<FoundersInviteHost />);
    await flush();
    expect(sheet()).toBeNull();
    expect(session.tracker.track.mock.calls.filter(([name]) => name === 'founders_invite_shown')).toHaveLength(1);
  });
});

describe('the choices (FR-006, FR-007)', () => {
  it('"Join the circle" joins this household and closes', async () => {
    setup();
    await opened();
    fireEvent.click(screen.getByRole('button', { name: 'Join the circle' }));
    await flush();
    expect(session.api.joinFoundersCircle).toHaveBeenCalledWith(baseFamily.id);
    expect(session.tracker.track).toHaveBeenCalledWith('founders_joined', { places_left: 36 });
    expect(session.refresh).toHaveBeenCalled();
    expect(sheet()).toBeNull();
  });

  it('full: closes, says so, and tracks it', async () => {
    session.api = fakeApi({ joinFoundersCircle: vi.fn().mockResolvedValue({ ok: false, error: 'founders_full' }) });
    const { client } = setup();
    await opened();
    fireEvent.click(screen.getByRole('button', { name: 'Join the circle' }));
    await flush();
    expect(sheet()).toBeNull();
    expect(screen.getByText("The Founders' circle just filled up. Thanks for your interest!")).toBeTruthy();
    expect(session.tracker.track).toHaveBeenCalledWith('founders_join_full', {});
    expect(client.getQueryData(['founders', 'placesLeft'])).toBe(0);
  });

  it('any other failure: says so and stays open', async () => {
    session.api = fakeApi({ joinFoundersCircle: vi.fn().mockResolvedValue({ ok: false, error: 'failed' }) });
    setup();
    await opened();
    fireEvent.click(screen.getByRole('button', { name: 'Join the circle' }));
    await flush();
    expect(sheet()).toBeTruthy();
    expect(screen.getByText("We couldn't add you right now. Try again in a moment.")).toBeTruthy();
    expect(session.tracker.track).not.toHaveBeenCalledWith('founders_joined', expect.anything());
  });

  it('"Not now" counts a dismissal for the household', async () => {
    session.api = fakeApi({ dismissFoundersInvite: vi.fn().mockResolvedValue({ ok: true, data: 1 }) });
    setup();
    await opened();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Not now' })));
    await flush();
    expect(session.api.dismissFoundersInvite).toHaveBeenCalledOnce();
    expect(session.tracker.track).toHaveBeenCalledWith('founders_invite_dismissed', { dismissal_count: 1 });
    expect(session.refresh).toHaveBeenCalled();
    expect(sheet()).toBeNull();
  });
});
