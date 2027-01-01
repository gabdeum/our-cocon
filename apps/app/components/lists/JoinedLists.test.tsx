// Spec 120, wired: "Add to your cocon" on a shared list's page (FR-001), the list in the app, our own
// recipes put on it and taken off (FR-005), and taken out of the cocon again (FR-003).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import type { JoinedList, RecipeListItem } from '@cocon/data';
import { expectAccessible } from '../../test/axe';
import { family, gabriel } from '../../test/fakes';
import { render } from '../../test/render';
import { ToastProvider } from '../../lib/toast';

const h = vi.hoisted(() => ({
  token: 'a'.repeat(43),
  status: 'ready',
  waiting: null as unknown,
  router: { push: vi.fn(), replace: vi.fn(), back: vi.fn(), canGoBack: () => true, dismissTo: vi.fn() },
  tracker: { track: vi.fn() },
  load: vi.fn(),
  edit: vi.fn(),
  remember: vi.fn(),
  data: {} as Record<string, ReturnType<typeof vi.fn>>,
}));
vi.mock('react-native', async (actual) => ({ ...(await actual<typeof import('react-native')>()), useWindowDimensions: () => ({ width: 390, height: 844, scale: 2, fontScale: 1 }) }));
vi.mock('expo-router', () => ({ router: h.router, useLocalSearchParams: () => ({ token: h.token, id: 'j' }), usePathname: () => '/lists', Redirect: () => null }));
vi.mock('expo-linking', () => ({ createURL: (p: string) => `ourcocon://${p}` }));
vi.mock('expo-clipboard', () => ({ setStringAsync: vi.fn() }));
vi.mock('expo-crypto', () => ({ randomUUID: () => 'x' }));
vi.mock('expo-image-picker', () => ({}));
vi.mock('expo-image-manipulator', () => ({}));
vi.mock('../WebHead', () => ({ WebHead: () => null }));
vi.mock('../../lib/online', () => ({ useOnline: () => true }));
vi.mock('../../lib/tracker', () => ({ config: { supabaseUrl: 'http://localhost', supabaseAnonKey: 'anon' } }));
vi.mock('../../lib/supabase', () => {
  const channel = { on: () => channel, subscribe: () => channel };
  return { supabase: { channel: () => channel, removeChannel: () => Promise.resolve() } };
});
vi.mock('../../lib/session', () => {
  const client = {};
  const ready = { status: 'ready', family, members: [gabriel], me: gabriel, userId: gabriel.user_id };
  const others: Record<string, unknown> = { signedOut: { status: 'signedOut' }, noFamily: { status: 'noFamily' } };
  return { useSession: () => ({ state: others[h.status] ?? ready, client, tracker: h.tracker, refresh: () => Promise.resolve() }) };
});
vi.mock('../../lib/pending-save', async (actual) => ({ ...(await actual<typeof import('../../lib/pending-save')>()), pendingSave: async () => h.waiting, clearPendingSave: async () => undefined, rememberPendingSave: h.remember }));
vi.mock('../../lib/shared-list', async (actual) => ({ ...(await actual<typeof import('../../lib/shared-list')>()), loadSharedList: h.load, editSharedList: h.edit }));
vi.mock('@cocon/data', async (actual) => {
  const real = await actual<typeof import('@cocon/data')>();
  const fakes = Object.fromEntries(['loadJoinedLists', 'joinSharedList', 'leaveJoinedList', 'lendRecipes', 'takeBackRecipe', 'loadRecipeList'].map((k) => [k, vi.fn()]));
  Object.assign(h.data, fakes);
  return { ...real, ...fakes };
});

const { default: SharedPage } = await import('../../app/l/[token]/index');
const { JoinedListScreen } = await import('./JoinedListScreen');

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const recipe = (n: number, name: string): RecipeListItem => ({
  id: id(n), name, description: null, serves: 4, total_minutes: 30, cuisine: null, best_months: [], photo_path: null, created_by: gabriel.user_id, source: 'app', source_text: null, followed_from: null, followed_maker: null, saved_from: null,
  stepCount: 1, created_at: `2026-12-2${n}T10:00:00Z`, ingredientNames: [], variantCount: 0,
});
const joined: JoinedList = { id: id(9), token: h.token, guest: id(8), type: 'recipe', name: 'Sunday recipes', shared_by: ['Nina'], access: 'edit', items: 1, ours: [id(1)], created_at: '2026-12-30T10:00:00Z' };
const page = { kind: 'recipe', list: { type: 'recipe', name: 'Sunday recipes', shared_by: ['Nina'], can_edit: false, access: 'edit', duration: 'none', expires_at: null, recipes: [{ id: id(5), name: 'Quiche', total_minutes: 30, serves: 4, variant_count: 0, from: 'Us', photo: null }] } };

beforeEach(() => {
  vi.clearAllMocks();
  h.status = 'ready';
  h.waiting = null;
  h.load.mockResolvedValue(page);
  h.data.loadJoinedLists?.mockResolvedValue([]);
  h.data.joinSharedList?.mockResolvedValue({ status: 'joined', id: joined.id });
  h.data.leaveJoinedList?.mockResolvedValue(undefined);
  h.data.lendRecipes?.mockResolvedValue(1);
  h.data.takeBackRecipe?.mockResolvedValue(undefined);
  h.data.loadRecipeList?.mockResolvedValue([recipe(1, 'Quiche'), recipe(2, 'Soup'), { ...recipe(3, 'Theirs'), followed_from: id(7), followed_maker: 'Nina' }]);
});
afterEach(cleanup);

const show = (node: ReactNode) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ToastProvider>{node}</ToastProvider>
    </QueryClientProvider>,
  );

describe('Add to your cocon', () => {
  it('adds the list and opens it in the app', async () => {
    show(<SharedPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Add to your cocon' }));
    expect(screen.getByText('Then you can put your own recipes on it. They stay yours.')).toBeTruthy();
    await waitFor(() => expect(h.router.replace).toHaveBeenCalledWith(`/lists/joined/${joined.id}`));
    expect(h.tracker.track).toHaveBeenCalledWith('shared_list_joined', { type: 'recipe' });
  });

  it('opens the family’s own list as its own, and sends no event', async () => {
    h.data.joinSharedList?.mockResolvedValue({ status: 'own', id: id(4) });
    show(<SharedPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Add to your cocon' }));
    await waitFor(() => expect(h.router.replace).toHaveBeenCalledWith(`/lists/${id(4)}`));
    expect(h.tracker.track).not.toHaveBeenCalled();
  });

  it('waits through signing in, then adds it', async () => {
    h.status = 'signedOut';
    show(<SharedPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Add to your cocon' }));
    await waitFor(() => expect(h.router.push).toHaveBeenCalledWith(`/welcome?next=${encodeURIComponent(`/l/${h.token}`)}`));
    expect(h.remember).toHaveBeenCalledWith({ token: h.token, list: true });
    expect(h.data.joinSharedList).not.toHaveBeenCalled();
    cleanup();

    h.status = 'ready';
    h.waiting = { token: h.token, list: true };
    show(<SharedPage />);
    await waitFor(() => expect(h.data.joinSharedList).toHaveBeenCalledOnce());
  });

  it('says it’s there already, or why it couldn’t', async () => {
    h.data.loadJoinedLists?.mockResolvedValue([joined]);
    show(<SharedPage />);
    fireEvent.click(await screen.findByRole('link', { name: 'Open' }).catch(() => screen.getByRole('button', { name: 'Open' })));
    expect(h.router.push).toHaveBeenCalledWith(`/lists/joined/${joined.id}`);
    cleanup();

    h.data.loadJoinedLists?.mockResolvedValue([]);
    h.data.joinSharedList?.mockRejectedValue({ message: 'too_many_lists' });
    show(<SharedPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Add to your cocon' }));
    expect(await screen.findByText('Your cocon already has 100 shared lists. Remove one first.')).toBeTruthy();
  });
});

describe('the list in the app', () => {
  const screenOf = (over: Partial<Parameters<typeof JoinedListScreen>[0]> = {}) => <JoinedListScreen list={joined} failed={false} onRetry={vi.fn()} onBack={vi.fn()} onLeft={vi.fn()} {...over} />;

  it('FR-005: puts our own recipes on it and takes ours off, never one we follow', async () => {
    show(screenOf());
    fireEvent.click(await screen.findByRole('button', { name: 'Add your recipes' }));
    await screen.findByText('1 of 2 selected');
    expect(screen.queryByRole('checkbox', { name: /Theirs/ })).toBeNull();
    fireEvent.click(screen.getByRole('checkbox', { name: /Quiche/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Soup/ }));
    h.data.lendRecipes?.mockResolvedValueOnce(null);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByText('A list can hold up to 500 recipes.');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save' }).getAttribute('aria-busy')).not.toBe('true'));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.queryAllByRole('checkbox')).toHaveLength(0));
    expect(h.data.takeBackRecipe).toHaveBeenCalledWith(expect.anything(), joined.id, id(1));
    expect(h.data.lendRecipes).toHaveBeenLastCalledWith(expect.anything(), joined.id, [id(2)]);
    expect(h.tracker.track).toHaveBeenCalledWith('shared_list_recipes_added', { count: 1, from: 'list' });
  });

  it('reads the list as the cocon, and only looks at one that isn’t for editing', async () => {
    h.load.mockResolvedValue({ ...page, list: { ...page.list, access: 'look' } });
    show(screenOf({ list: { ...joined, access: 'look' } }));
    expect(await screen.findByText('View only')).toBeTruthy();
    expect(h.load).toHaveBeenCalledWith(h.token, joined.guest, expect.anything(), expect.anything());
    expect(screen.queryByRole('button', { name: 'Add your recipes' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add to your cocon' })).toBeNull();
    await expectAccessible();
  });

  it('FR-003: asks before it’s taken out of the cocon', async () => {
    const onLeft = vi.fn();
    show(screenOf({ onLeft }));
    fireEvent.click(await screen.findByRole('button', { name: 'Remove from your cocon' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(onLeft).toHaveBeenCalledOnce());
    expect(h.data.leaveJoinedList).toHaveBeenCalledWith(expect.anything(), joined.id);
    expect(h.tracker.track).toHaveBeenCalledWith('shared_list_left', { type: 'recipe' });
  });

  it('says when the link has stopped, with the way back', async () => {
    const onBack = vi.fn();
    show(screenOf({ list: null, onBack }));
    expect(screen.getByText('This list is no longer shared.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Back/ }));
    expect(onBack).toHaveBeenCalledOnce();
  });
});
