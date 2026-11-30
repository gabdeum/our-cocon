// Spec 083 SC-001: the email's "Answer in the app" (/checkin/<id>?entry=email) opens that check-in
// for the member signed in, and says it came from the email.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { CLOSING_QUESTION } from '@cocon/feedback';
import { ToastProvider } from '../../lib/toast';
import { family, fakeTracker, gabriel } from '../../test/fakes';
import CheckinRoute from '../../app/checkin/[instanceId]';

const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';
const t = (s: string) => ({ en: s, fr: s, es: s });
vi.mock('expo-router', () => ({
  router: { canGoBack: () => true, back: vi.fn(), replace: vi.fn(), dismissTo: vi.fn() },
  useLocalSearchParams: () => ({ instanceId: ID, entry: 'email' }),
}));
vi.mock('@cocon/data', async (real) => ({
  ...(await real<typeof import('@cocon/data')>()),
  loadCheckin: vi.fn(async () => ({
    state: 'open',
    id: ID,
    answers: {},
    snapshot: {
      sets: [
        {
          feature: 'calendar',
          scenario: 'never_used',
          version: 1,
          label: t('Calendar'),
          intro: t('A few questions'),
          activeDays: 0,
          questions: [{ id: 'calendar.never_used.v1.why', type: 'yes_no', prompt: t('Did you know there is a family calendar?') }],
        },
      ],
      closing: CLOSING_QUESTION,
    },
  })),
}));
const tracker = fakeTracker();
vi.mock('../../lib/session', () => ({
  useSession: () => ({ state: { status: 'ready', userId: gabriel.user_id, me: gabriel, family, members: [gabriel] }, client: {}, tracker }),
}));

afterEach(cleanup);

describe('/checkin/[instanceId] from the email', () => {
  it('SC-001: opens the check-in and records the email as how it was opened', async () => {
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <ToastProvider>
          <CheckinRoute />
        </ToastProvider>
      </QueryClientProvider>,
    );
    expect(await screen.findByRole('heading', { name: 'Did you know there is a family calendar?' })).toBeTruthy();
    await waitFor(() => expect(tracker.track).toHaveBeenCalledWith('checkin_opened', { instance_id: ID, entry: 'email' }));
  });
});
