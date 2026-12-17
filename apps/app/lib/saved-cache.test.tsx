// The query cache is saved on the device as JSON (lib/query.ts) and read back on the next open. A
// Set or a Map saved that way comes back as `{}`: the Lists tab crashed on reopening once a list
// existed (spec 106's shared list ids), and the reminder sheet would have on its quiet hours
// (spec 059). These open both hooks on a cache saved by that earlier version and on a fresh one.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { family, fakeTracker, gabriel } from '../test/fakes';
import { ToastProvider } from './toast';
import { sharedListIdsKey } from './list-share';
import { useListsData } from '../components/lists/use-lists';
import { useReminderContext } from './reminder-actions';

vi.mock('expo-router', () => ({ router: { push: vi.fn(), navigate: vi.fn() }, useFocusEffect: vi.fn() }));
vi.mock('expo-linking', () => ({ createURL: (p: string) => `ourcocon://${p}` }));
vi.mock('expo-clipboard', () => ({ setStringAsync: vi.fn() }));
vi.mock('expo-image-picker', () => ({}));
vi.mock('expo-image-manipulator', () => ({ ImageManipulator: {}, SaveFormat: { JPEG: 'jpeg' } }));
vi.mock('expo-crypto', () => ({ randomUUID: () => '00000000-0000-4000-8000-000000000001' }));

// No server: every query not seeded below fails quietly, as it would offline.
vi.mock('./session', () => ({
  useSession: () => ({
    state: { status: 'ready', userId: gabriel.user_id, me: gabriel, family, members: [gabriel] },
    client: {},
    tracker: fakeTracker(),
  }),
}));

const quietKey = ['member_calendar_settings', 'family', family.id];

afterEach(cleanup);

function setup(seed: (client: QueryClient) => void) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  seed(client);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <ToastProvider>{children}</ToastProvider>
    </QueryClientProvider>
  );
  return wrapper;
}

describe('a query cache read back from the device', () => {
  it('opens Lists on shared list ids saved as {} by an earlier version', async () => {
    const wrapper = setup((c) => c.setQueryData(sharedListIdsKey(family.id), {}));
    const { result } = renderHook(() => useListsData(), { wrapper });
    await waitFor(() => expect(result.current.shared).toEqual(new Set()));
  });

  it('marks shared lists from the saved array', async () => {
    const wrapper = setup((c) => c.setQueryData(sharedListIdsKey(family.id), JSON.parse(JSON.stringify(['l1', 'l2']))));
    const { result } = renderHook(() => useListsData(), { wrapper });
    await waitFor(() => expect(result.current.shared).toEqual(new Set(['l1', 'l2'])));
  });

  it('reads quiet hours saved as {} by an earlier version as unknown', async () => {
    const wrapper = setup((c) => c.setQueryData(quietKey, {}));
    const { result } = renderHook(() => useReminderContext(), { wrapper });
    await waitFor(() => expect(result.current.quietHours).toBeUndefined());
  });

  it('reads each person’s quiet hours from the saved entries', async () => {
    const entry = { quiet: { from: '21:00', to: '08:00' }, timeFormat: '24h' };
    const wrapper = setup((c) => c.setQueryData(quietKey, JSON.parse(JSON.stringify([[gabriel.id, entry]]))));
    const { result } = renderHook(() => useReminderContext(), { wrapper });
    await waitFor(() => expect(result.current.quietHours?.get(gabriel.id)).toEqual(entry));
  });
});
