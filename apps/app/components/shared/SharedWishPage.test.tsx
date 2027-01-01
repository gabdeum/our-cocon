// Spec 117 FR-004, wired: the shared wish list's page (/l/[token]) with its form over it.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '../../test/render';
import { ToastProvider } from '../../lib/toast';
import { sharedListKey } from '../../lib/shared-list';

const h = vi.hoisted(() => ({ load: vi.fn(), edit: vi.fn(), token: 'a'.repeat(43), width: 1280 }));
vi.mock('react-native', async (actual) => ({ ...(await actual<typeof import('react-native')>()), useWindowDimensions: () => ({ width: h.width, height: 844, scale: 2, fontScale: 1 }) }));
vi.mock('expo-router', () => ({ router: { push: vi.fn() }, useLocalSearchParams: () => ({ token: h.token }) }));
vi.mock('../../lib/session', () => {
  const client = {};
  return { useSession: () => ({ state: { status: 'signedOut' }, client, tracker: { track: vi.fn() } }) };
});
vi.mock('../WebHead', () => ({ WebHead: () => null }));
vi.mock('../../lib/tracker', () => ({ config: { supabaseUrl: 'http://localhost', supabaseAnonKey: 'anon' } }));
vi.mock('../../lib/supabase', () => {
  const channel = { on: () => channel, subscribe: () => channel };
  return { supabase: { channel: () => channel, removeChannel: () => Promise.resolve() } };
});
vi.mock('expo-linking', () => ({ createURL: (p: string) => `ourcocon://${p}` }));
vi.mock('expo-clipboard', () => ({ setStringAsync: vi.fn() }));
vi.mock('expo-crypto', () => ({ randomUUID: () => crypto.randomUUID() }));
vi.mock('expo-image-picker', () => ({}));
vi.mock('expo-image-manipulator', () => ({ ImageManipulator: {}, SaveFormat: { JPEG: 'jpeg' } }));
vi.mock('../../lib/shared-list', async (actual) => ({ ...(await actual<typeof import('../../lib/shared-list')>()), loadSharedList: h.load, editSharedList: h.edit }));

const { default: SharedPage } = await import('../../app/l/[token]/index');

const lamp = {
  id: '11111111-1111-4111-8111-111111111111', name: 'Floor lamp', price_cents: null, currency: null, shop_url: null, shop_name: null, photo: null,
  note: '', most_wanted: false, tags: [], case: 1, taken: false, held: false, taken_by: null, mine: null, raised_cents: 0, chip_in_count: 0,
};
const room = {
  kind: 'gift',
  list: { type: 'gift', name: 'Living room', shared_by: ['Eva'], expires_at: null, can_edit: false, access: 'edit', event_date: null, gift_mode: false, closed: false, gifts: [lamp] },
};
let client: QueryClient;
const show = async () => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <SharedPage />
      </ToastProvider>
    </QueryClientProvider>,
  );
  await screen.findByText('Floor lamp');
};
const click = (name: string) => act(async () => void fireEvent.click(screen.getByRole('button', { name })));

beforeEach(() => {
  h.width = 1280;
  h.load.mockResolvedValue(room);
  h.edit.mockResolvedValue('ok');
});
afterEach(cleanup);

it('Add an item opens the form over the list, which can’t be reached behind it, and saves', async () => {
  await show();
  await click('Add an item');
  expect(screen.getByText('Floor lamp').closest('[inert]')).not.toBeNull();
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Rug' } });
  await click('Save');
  expect(h.edit).toHaveBeenCalledWith(h.token, expect.anything(), expect.objectContaining({ op: 'item_add', item: expect.objectContaining({ name: 'Rug' }) }), expect.anything());
  expect(screen.queryByLabelText('Name')).toBeNull();
  expect(screen.getByText('Floor lamp').closest('[inert]')).toBeNull();
});

it('keeps what was typed when the link stops', async () => {
  h.width = 390;
  await show();
  await click('Add an item');
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Rug' } });
  await act(async () => client.setQueryData(sharedListKey(h.token), { kind: 'not_shared' }));

  expect(await screen.findByText('This list is no longer shared.')).toBeTruthy();
  expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Rug');
});
