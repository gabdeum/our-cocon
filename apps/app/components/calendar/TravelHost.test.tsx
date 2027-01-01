// Spec 071 FR-001: the travel sheet opens over the app, but never over the page that connects an
// AI assistant (or a shared page, sign-in, joining); it opens on the next screen instead.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from '../../lib/toast';
import { fakeTracker, family, flush, gabriel } from '../../test/fakes';
import { TravelHost } from './TravelHost';

const route = { segments: ['(tabs)'] as string[] };
vi.mock('expo-router', () => ({ useSegments: () => route.segments }));
vi.mock('@cocon/data', async (original) => ({
  ...(await original<object>()),
  loadCalendarSettings: () => Promise.resolve({ homeTimeZone: 'Europe/Paris' }),
  loadMemberTravel: () => Promise.resolve({ awayTimeZone: null, askedTimeZone: null }),
}));
vi.mock('../../lib/clock', async (original) => ({ ...(await original<object>()), deviceTimeZone: () => 'America/Mexico_City' }));
vi.mock('../../lib/calendar-prefs', () => ({ useCalendarDisplay: () => ({ prefs: { use24h: false } }) }));
const session = { tracker: fakeTracker() };
vi.mock('../../lib/session', () => ({
  useSession: () => ({ state: { status: 'ready', userId: gabriel.user_id, me: gabriel, family, members: [gabriel] }, client: {}, tracker: session.tracker }),
}));

const onAsking = vi.fn();
const tree = (client: QueryClient) => (
  <QueryClientProvider client={client}>
    <ToastProvider>
      <TravelHost onAsking={onAsking} />
    </ToastProvider>
  </QueryClientProvider>
);
const newClient = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });
const title = () => screen.queryByText('You’re on Mexico City time');

beforeEach(() => {
  route.segments = ['(tabs)'];
  session.tracker = fakeTracker();
  onAsking.mockClear();
});
afterEach(cleanup);

describe('where the travel sheet opens', () => {
  it('opens over the app on another clock', async () => {
    render(tree(newClient()));
    await waitFor(() => expect(title()).toBeTruthy());
    expect(session.tracker.track).toHaveBeenCalledWith('travel_time_zone_asked', {});
  });

  it.each(['oauth', 'auth', 'join', 'welcome', 'r', 'e', 'g', 'l'])('waits on /%s, then opens on the next screen', async (first) => {
    route.segments = [first];
    const client = newClient();
    const view = render(tree(client));
    await waitFor(() => expect(client.isFetching()).toBe(0));
    await flush();
    expect(title()).toBeNull();
    expect(session.tracker.track).not.toHaveBeenCalled();
    expect(onAsking).not.toHaveBeenCalledWith(true);

    route.segments = ['(tabs)'];
    view.rerender(tree(client));
    await waitFor(() => expect(title()).toBeTruthy());
  });
});
