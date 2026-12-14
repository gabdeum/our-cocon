// Spec 083 SC-005: /settings/admin-checkins sends anyone but the app admin back to the Menu, and
// shows the screen to the admin.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from '../../lib/toast';
import { family, fakeTracker, gabriel } from '../../test/fakes';
import AdminCheckinsRoute from '../../app/settings/admin-checkins';

const redirects: string[] = [];
// The split view beside the Menu has its own test (SettingsShell.test.tsx).
vi.mock('./SettingsShell', () => ({ SettingsShell: ({ children }: { children: React.ReactNode }) => children }));
vi.mock('expo-router', () => ({
  router: { canGoBack: () => true, back: vi.fn(), replace: vi.fn(), push: vi.fn() },
  Redirect: ({ href }: { href: string }) => {
    redirects.push(href);
    return null;
  },
}));
vi.mock('../../lib/language', () => ({ useLanguage: () => ({ language: 'en' }) }));

let admin = false;
const client = {
  rpc: (name: string) => Promise.resolve({ data: name === 'is_app_admin' ? admin : null, error: null }),
  from: () => ({ select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: null, error: null }) }) }) }),
};
const tracker = fakeTracker();
vi.mock('../../lib/session', () => ({
  useSession: () => ({ state: { status: 'ready', userId: gabriel.user_id, me: gabriel, family, members: [gabriel] }, client, tracker }),
}));

afterEach(() => {
  cleanup();
  redirects.length = 0;
});

const setup = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ToastProvider>
        <AdminCheckinsRoute />
      </ToastProvider>
    </QueryClientProvider>,
  );

describe('/settings/admin-checkins', () => {
  it('SC-005: a non-admin goes back to the Menu', async () => {
    admin = false;
    setup();
    await waitFor(() => expect(redirects).toEqual(['/menu']));
    expect(screen.queryByText('Pause check-ins')).toBeNull();
  });

  it('the app admin gets the screen', async () => {
    admin = true;
    setup();
    expect(await screen.findByText('Pause check-ins')).toBeTruthy();
    expect(redirects).toEqual([]);
  });
});
