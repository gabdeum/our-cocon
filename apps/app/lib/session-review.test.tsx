// Spec 093 FR-007, SC-004: a review account's session sends nothing to PostHog; a normal one does.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createTracker } from '@cocon/schemas';
import { SessionProvider } from './session';
import { family, flush, gabriel } from '../test/fakes';

afterEach(cleanup);

const userId = '0b9f3c1e-2a4d-4e5f-8a6b-7c8d9e0f1a2b';

function signIn(appMetadata: Record<string, unknown>) {
  const transport = { capture: vi.fn(), identify: vi.fn(), group: vi.fn(), reset: vi.fn(), register: vi.fn() };
  const session = { user: { id: userId, email: 'review-apple@ourcocon.com', user_metadata: {}, app_metadata: appMetadata } };
  const client = {
    auth: {
      getSession: vi.fn(() => Promise.resolve({ data: { session } })),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
      signOut: vi.fn(() => Promise.resolve({ error: null })),
    },
    from: vi.fn((table: string) => ({ select: vi.fn(() => Promise.resolve({ data: table === 'members' ? [gabriel] : [family], error: null })) })),
    rpc: vi.fn(() => Promise.resolve({ data: null, error: null })),
  };
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <SessionProvider client={client as never} tracker={createTracker(transport)}>
        <span />
      </SessionProvider>
    </QueryClientProvider>,
  );
  return transport;
}

describe('review accounts and analytics', () => {
  it('identifies no one for a review account', async () => {
    const transport = signIn({ provider: 'email', review: true });
    await flush();
    await flush();
    expect(transport.identify).not.toHaveBeenCalled();
    expect(transport.group).not.toHaveBeenCalled();
  });

  it('identifies everyone else as before', async () => {
    const transport = signIn({ provider: 'email' });
    await flush();
    await flush();
    expect(transport.identify).toHaveBeenCalledWith(userId);
  });
});
