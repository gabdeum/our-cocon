// Spec 080 FR-010: a family that said "Not now" can still join the Founders' circle from Plan, while
// places are left; "Not now" there only closes the sheet.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from '../../lib/toast';
import type { Family } from '../../lib/session';
import { fakeApi, fakeTracker, family as baseFamily, flush, gabriel } from '../../test/fakes';
import { FoundersJoinRow } from './FoundersJoinRow';

const session = { family: baseFamily as Family, api: fakeApi(), tracker: fakeTracker(), refresh: vi.fn(() => Promise.resolve()) };
vi.mock('../../lib/session', () => ({
  useSession: () => ({
    state: { status: 'ready', userId: gabriel.user_id, me: gabriel, family: session.family, members: [gabriel] },
    api: session.api,
    tracker: session.tracker,
    refresh: session.refresh,
  }),
}));

beforeEach(() => {
  session.family = { ...baseFamily, created_at: new Date(Date.now() - 30 * 86_400_000).toISOString(), founders_invite_dismissals: 1 };
  session.api = fakeApi();
  session.tracker = fakeTracker();
  session.refresh = vi.fn(() => Promise.resolve());
});
afterEach(cleanup);

const setup = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ToastProvider>
        <FoundersJoinRow />
      </ToastProvider>
    </QueryClientProvider>,
  );
const row = () => screen.queryByRole('link', { name: /^Join the Founders' circle/ });
const join = () => screen.queryByRole('button', { name: 'Join the circle' });
const openSheet = () => fireEvent.click(screen.getByRole('link', { name: /^Join the Founders' circle/ }));
const tapJoin = () => fireEvent.click(screen.getByRole('button', { name: 'Join the circle' }));

describe("joining the Founders' circle from Plan", () => {
  it('shows the places left after a "Not now", opens the sheet and joins', async () => {
    setup();
    expect(await screen.findByText('37 of 100 places left')).toBeTruthy();
    expect(join()).toBeNull();
    openSheet();
    expect(session.tracker.track).toHaveBeenCalledWith('founders_invite_shown', { places_left: 37, source: 'settings' });
    tapJoin();
    await flush();
    expect(session.api.joinFoundersCircle).toHaveBeenCalledWith(baseFamily.id);
    expect(session.tracker.track).toHaveBeenCalledWith('founders_joined', { places_left: 36 });
    expect(session.refresh).toHaveBeenCalled();
    expect(join()).toBeNull();
  });

  it('"Not now" only closes: the row stays and nothing is counted', async () => {
    setup();
    await screen.findByText('37 of 100 places left');
    openSheet();
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
    await flush();
    expect(join()).toBeNull();
    expect(row()).toBeTruthy();
    expect(session.api.dismissFoundersInvite).not.toHaveBeenCalled();
  });

  it('goes once the last place is taken', async () => {
    session.api = fakeApi({ joinFoundersCircle: vi.fn().mockResolvedValue({ ok: false, error: 'founders_full' }) });
    setup();
    await screen.findByText('37 of 100 places left');
    openSheet();
    tapJoin();
    await flush();
    expect(screen.getByText("The Founders' circle just filled up. Thanks for your interest!")).toBeTruthy();
    expect(row()).toBeNull();
  });

  it.each([
    ['the circle is full', {}, 0],
    ['the family joined before', { founders_joined_at: '2026-11-01T10:00:00Z', founders_left_at: '2026-11-20T10:00:00Z' }, 37],
    ['the family is under 7 days old', { created_at: new Date().toISOString() }, 37],
  ])('is not there when %s', async (_why, over, places) => {
    session.family = { ...session.family, ...over };
    session.api = fakeApi({ foundersPlacesLeft: vi.fn().mockResolvedValue({ ok: true, data: places }) });
    setup();
    await flush();
    expect(row()).toBeNull();
  });
});
