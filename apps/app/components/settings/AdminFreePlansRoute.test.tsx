// Spec 095 SC-006: /settings/admin-free-plans sends anyone but an app admin back to the Menu, and
// shows the free plans to the admin.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from '../../lib/toast';
import { family, fakeTracker, gabriel } from '../../test/fakes';
import AdminFreePlansRoute from '../../app/settings/admin-free-plans';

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
vi.mock('../../lib/calendar-prefs', () => ({ useCalendarDisplay: () => ({ prefs: { weekStartsOn: 1 } }) }));

let admin = false;
const plans = [{ family_id: '7b1c2d3e-4f50-4a61-8b72-9c83d4e5f601', name: 'Les Demange', members: ['Mamie', 'Papi'], until: 'infinity' }];
const client = { rpc: (name: string) => Promise.resolve({ data: name === 'is_app_admin' ? admin : name === 'admin_free_plans' ? plans : null, error: null }) };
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
        <AdminFreePlansRoute />
      </ToastProvider>
    </QueryClientProvider>,
  );

describe('/settings/admin-free-plans', () => {
  it('SC-006: a non-admin goes back to the Menu', async () => {
    admin = false;
    setup();
    await waitFor(() => expect(redirects).toEqual(['/menu']));
    expect(screen.queryByText('Les Demange')).toBeNull();
  });

  it('the app admin sees the families on a free plan', async () => {
    admin = true;
    setup();
    expect(await screen.findByText('Les Demange')).toBeTruthy();
    expect(screen.getByText('Mamie, Papi · Free for good')).toBeTruthy();
    expect(redirects).toEqual([]);
  });
});
