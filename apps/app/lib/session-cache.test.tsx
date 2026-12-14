// Spec 004 edge case: offline, cached data stays readable, including after a reload.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider, onlineManager } from '@tanstack/react-query';
import { SessionProvider, familyKey, useSession, type SessionState } from './session';
import { alex, fakeTracker, family, flush, gabriel } from '../test/fakes';

afterEach(() => {
  cleanup();
  onlineManager.setOnline(true);
});

const session = { user: { id: gabriel.user_id, email: 'gabriel@example.com', user_metadata: {} } };
const cached: SessionState = { status: 'ready', userId: gabriel.user_id, me: gabriel, family, members: [gabriel, alex] };

function fakeClient(rows: () => Promise<{ data: unknown[] | null; error: unknown }>, signedIn: typeof session | null = session) {
  return {
    auth: {
      getSession: vi.fn(() => Promise.resolve({ data: { session: signedIn } })),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
      signOut: vi.fn(() => Promise.resolve({ error: null })),
    },
    from: vi.fn(() => ({ select: vi.fn(rows) })),
    rpc: vi.fn(),
  };
}

function Status() {
  const { state } = useSession();
  return <span role="status">{state.status === 'ready' ? `ready:${state.family.name}` : state.status}</span>;
}

function setup(client: ReturnType<typeof fakeClient>, queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })) {
  render(
    <QueryClientProvider client={queryClient}>
      <SessionProvider client={client as never} tracker={fakeTracker()}>
        <Status />
      </SessionProvider>
    </QueryClientProvider>,
  );
  return queryClient;
}

describe('SessionProvider cache', () => {
  it('keeps the cached family on an offline reload instead of asking to set one up', async () => {
    onlineManager.setOnline(false);
    const client = fakeClient(() => Promise.reject(new TypeError('Failed to fetch')));
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    queryClient.setQueryData(familyKey(gabriel.user_id), cached);
    queryClient.setQueryData(['cache-owner'], gabriel.user_id);
    setup(client, queryClient);
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('ready:The Demanges'));
  });

  it('loads the family online', async () => {
    const client = fakeClient(() => Promise.resolve({ data: [], error: null }));
    client.from.mockImplementation(((table: string) => ({
      select: vi.fn(() => Promise.resolve({ data: table === 'members' ? [gabriel] : [family], error: null })),
    })) as never);
    setup(client);
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('ready:The Demanges'));
  });

  it("sets the family's home time zone from this device once the family is loaded (spec 035)", async () => {
    const client = fakeClient(() => Promise.resolve({ data: [], error: null }));
    client.from.mockImplementation(((table: string) => ({
      select: vi.fn(() => Promise.resolve({ data: table === 'members' ? [gabriel] : [family], error: null })),
    })) as never);
    client.rpc.mockResolvedValue({ data: null, error: null });
    setup(client);
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('ready:The Demanges'));
    expect(client.rpc.mock.calls).toEqual([['claim_home_time_zone', { tz: Intl.DateTimeFormat().resolvedOptions().timeZone }]]);
  });

  it('sets no time zone while signed out', async () => {
    const client = fakeClient(() => Promise.resolve({ data: [], error: null }), null);
    setup(client);
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('signedOut'));
    expect(client.rpc).not.toHaveBeenCalled();
  });

  it('falls back to no family when the load fails online with nothing cached', async () => {
    setup(fakeClient(() => Promise.reject(new Error('boom'))));
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('noFamily'));
  });

  it('empties the cache on sign-out, so the next person sees nothing', async () => {
    const client = fakeClient(() => Promise.resolve({ data: [], error: null }));
    const queryClient = new QueryClient();
    const persister = { removeClient: vi.fn(() => Promise.resolve()) };
    const clearDevice = vi.fn(() => Promise.resolve());
    // Spec 046: the phone's push registration goes while still signed in (RLS needs the member).
    let signedOutFirst: boolean | null = null;
    const beforeSignOut = vi.fn(async () => void (signedOutFirst = client.auth.signOut.mock.calls.length > 0));
    function SignOut() {
      const { signOut } = useSession();
      return (
        <button type="button" onClick={() => void signOut()}>
          Sign out
        </button>
      );
    }
    render(
      <QueryClientProvider client={queryClient}>
        <SessionProvider client={client as never} tracker={fakeTracker()} persister={persister} clearDevice={clearDevice} beforeSignOut={beforeSignOut}>
          <SignOut />
        </SessionProvider>
      </QueryClientProvider>,
    );
    await flush();
    queryClient.setQueryData(['grocery_items'], [{ id: 'x' }]);
    screen.getByRole('button', { name: 'Sign out' }).click();
    await flush();
    expect(queryClient.getQueryData(['grocery_items'])).toBeUndefined();
    expect(persister.removeClient).toHaveBeenCalled();
    // Their timers (with step names) go too (spec 010).
    expect(clearDevice).toHaveBeenCalledWith(gabriel.user_id);
    expect(beforeSignOut).toHaveBeenCalledOnce();
    expect(signedOutFirst).toBe(false);
    expect(client.auth.signOut).toHaveBeenCalled();
  });

  it("wipes a restored cache that belongs to someone else before it is read", async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    queryClient.setQueryData(['cache-owner'], 'u-someone-else');
    queryClient.setQueryData(['grocery_items'], [{ id: 'theirs' }]);
    setup(fakeClient(() => new Promise(() => undefined)), queryClient);
    await flush();
    expect(queryClient.getQueryData(['grocery_items'])).toBeUndefined();
    expect(queryClient.getQueryData(['cache-owner'])).toBe(gabriel.user_id);
  });

  it('wipes a restored cache when nobody is signed in at startup', async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(['cache-owner'], gabriel.user_id);
    queryClient.setQueryData(['grocery_items'], [{ id: 'x' }]);
    setup(fakeClient(() => new Promise(() => undefined), null), queryClient);
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('signedOut'));
    expect(queryClient.getQueryData(['grocery_items'])).toBeUndefined();
  });

  it("keeps the owner's own cache", async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(['cache-owner'], gabriel.user_id);
    queryClient.setQueryData(['grocery_items'], [{ id: 'mine' }]);
    setup(fakeClient(() => new Promise(() => undefined)), queryClient);
    await flush();
    expect(queryClient.getQueryData(['grocery_items'])).toEqual([{ id: 'mine' }]);
  });

  describe('offline with an expired token (Supabase can’t refresh it)', () => {
    function offlineStart(stored: typeof session | null) {
      onlineManager.setOnline(false);
      const client = fakeClient(() => Promise.reject(new TypeError('Failed to fetch')));
      // The refresh retries for about half a minute, then answers "no session".
      let answer: (v: { data: { session: null } }) => void = () => undefined;
      client.auth.getSession.mockReturnValue(new Promise((resolve) => (answer = resolve)) as never);
      const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      queryClient.setQueryData(familyKey(gabriel.user_id), cached);
      queryClient.setQueryData(['cache-owner'], gabriel.user_id);
      queryClient.setQueryData(['grocery_items'], [{ id: 'mine' }]);
      render(
        <QueryClientProvider client={queryClient}>
          <SessionProvider client={client as never} tracker={fakeTracker()} storedSession={async () => stored as never}>
            <Status />
          </SessionProvider>
        </QueryClientProvider>,
      );
      return { queryClient, answer: () => answer({ data: { session: null } }) };
    }

    it('opens on the cached family at once, from the session saved on the device', async () => {
      offlineStart(session);
      await waitFor(() => expect(screen.getByRole('status').textContent).toBe('ready:The Demanges'));
    });

    it('stays signed in, with its data, when the refresh gives up', async () => {
      const { queryClient, answer } = offlineStart(session);
      await waitFor(() => expect(screen.getByRole('status').textContent).toBe('ready:The Demanges'));
      answer();
      await flush();
      expect(screen.getByRole('status').textContent).toBe('ready:The Demanges');
      expect(queryClient.getQueryData(['grocery_items'])).toEqual([{ id: 'mine' }]);
    });

    it('signed out (nothing saved on the device): signed out, cache emptied', async () => {
      const { queryClient, answer } = offlineStart(null);
      answer();
      await waitFor(() => expect(screen.getByRole('status').textContent).toBe('signedOut'));
      expect(queryClient.getQueryData(['grocery_items'])).toBeUndefined();
    });

    it('signing out offline forgets the saved session, so the next start is signed out', async () => {
      onlineManager.setOnline(false);
      let saved: typeof session | null = session;
      const client = fakeClient(() => Promise.reject(new TypeError('Failed to fetch')));
      // Supabase can't load the session to revoke it: it returns early and keeps it on the device.
      client.auth.signOut.mockResolvedValue({ error: new Error('Failed to fetch') } as never);
      const forget = vi.fn(async () => void (saved = null));
      const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      queryClient.setQueryData(familyKey(gabriel.user_id), cached);
      queryClient.setQueryData(['cache-owner'], gabriel.user_id);
      function SignOut() {
        const { signOut } = useSession();
        return (
          <button type="button" onClick={() => void signOut()}>
            Sign out
          </button>
        );
      }
      render(
        <QueryClientProvider client={queryClient}>
          <SessionProvider client={client as never} tracker={fakeTracker()} storedSession={async () => saved as never} forgetStoredSession={forget}>
            <Status />
            <SignOut />
          </SessionProvider>
        </QueryClientProvider>,
      );
      await waitFor(() => expect(screen.getByRole('status').textContent).toBe('ready:The Demanges'));
      screen.getByRole('button', { name: 'Sign out' }).click();
      await waitFor(() => expect(screen.getByRole('status').textContent).toBe('signedOut'));
      expect(forget).toHaveBeenCalled();
      expect(saved).toBeNull();
    });
  });
});
