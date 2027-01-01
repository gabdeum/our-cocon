// Spec 117 FR-005, wired: the line about a guest's changes on a wish list, its Undo and its event.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { StoredList } from '@cocon/data';
import { family, gabriel, notFollowed } from '../../test/fakes';
import { render } from '../../test/render';
import { ToastProvider } from '../../lib/toast';

const h = vi.hoisted(() => ({ track: vi.fn(), load: vi.fn(), undo: vi.fn() }));
vi.mock('expo-image-picker', () => ({}));
vi.mock('expo-image-manipulator', () => ({ ImageManipulator: {}, SaveFormat: { JPEG: 'jpeg' } }));
vi.mock('expo-crypto', () => ({ randomUUID: () => 'x' }));
vi.mock('../../lib/session', () => {
  const client = {};
  return { useSession: () => ({ state: { status: 'ready', family, members: [gabriel], me: gabriel, userId: gabriel.user_id }, client, tracker: { track: h.track } }) };
});
vi.mock('@cocon/data', async (actual) => ({ ...(await actual<typeof import('@cocon/data')>()), loadGuestEdit: h.load, undoGuestEdit: h.undo }));

const { GiftList } = await import('./GiftList');
const { useGuestEdit } = await import('./use-guest-edit');

const room: StoredList = {
  id: '00000000-0000-4000-8000-000000000001', type: 'gift', name: 'Living room', visibility: 'family', body: '', settings: { gift_mode: false }, edited_by: gabriel.user_id, edited_at: '2026-12-30T10:00:00Z', edited_via_link: false,
  ...notFollowed, created_by: gabriel.user_id, created_at: '2026-12-30T10:00:00Z', source: 'app',
};
function Page({ list }: { list: StoredList }) {
  const nothing = () => undefined;
  return <GiftList list={list} gifts={[]} photoUrls={{}} tracker={{ track: h.track } as never} today="2026-12-30" online onBack={nothing} onSettings={nothing} onAdd={nothing} onEdit={nothing} onDelete={nothing} guestEdit={useGuestEdit(list)} />;
}
const show = (list = room) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ToastProvider>
        <Page list={list} />
      </ToastProvider>
    </QueryClientProvider>,
  );
const undo = async () => act(async () => void fireEvent.click(await screen.findByText('Undo')));

beforeEach(() => {
  vi.clearAllMocks();
  h.load.mockResolvedValue({ id: 'e1', edited_at: new Date(Date.now() - 2 * 60_000).toISOString() });
});
afterEach(cleanup);

it('a wish list says a guest changed it; Undo counts once done', async () => {
  h.undo.mockResolvedValue('ok');
  show();
  expect(await screen.findByText('Changed via the shared link · 2 min ago')).toBeTruthy();
  await undo();
  expect(h.undo).toHaveBeenCalledWith({}, 'e1', false);
  expect(h.track).toHaveBeenCalledWith('shared_list_edit_undone', { type: 'gift' });
});

it('asks first when the family changed the same things, and counts only the real one', async () => {
  h.undo.mockResolvedValueOnce('changed').mockResolvedValueOnce('ok');
  show();
  await undo();
  expect(h.track).not.toHaveBeenCalledWith('shared_list_edit_undone', expect.anything());
  await act(async () => void fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Undo' })));
  expect(h.undo).toHaveBeenLastCalledWith({}, 'e1', true);
  expect(h.track).toHaveBeenCalledWith('shared_list_edit_undone', { type: 'gift' });
});

it('too late, or no connection: says so, counts nothing', async () => {
  const { strings } = await import('../../strings');
  h.undo.mockResolvedValueOnce('gone').mockRejectedValueOnce(new Error('down'));
  show();
  await undo();
  expect(await screen.findByText(strings.lists.guestEdit.gone)).toBeTruthy();
  await undo();
  expect(await screen.findByText(strings.lists.guestEdit.failed)).toBeTruthy();
  expect(h.track).not.toHaveBeenCalledWith('shared_list_edit_undone', expect.anything());
});

it('spec 120: movie and recipe lists too', async () => {
  for (const type of ['movie', 'recipe'] as const) {
    show({ ...room, type });
    await undo();
    await waitFor(() => expect(h.track).toHaveBeenCalledWith('shared_list_edit_undone', { type }));
    cleanup();
  }
});

it('never asked for an Only me list or a followed one', async () => {
  for (const over of [{ visibility: 'private' }, { follows_source: 'cocon' }] as Partial<StoredList>[]) {
    show({ ...room, ...over });
    await waitFor(() => expect(screen.getAllByText('Living room').length).toBeGreaterThan(0));
    cleanup();
  }
  expect(h.load).not.toHaveBeenCalled();
});
