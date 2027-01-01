// Spec 114: New list's recipe steps (FR-003–FR-005), the list's page (FR-007), its settings (FR-008),
// Add to a list (FR-009) and the shared page (FR-012).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { RecipeListItem, StoredList } from '@cocon/data';
import type { SharedRecipeListResponse } from '@cocon/schemas';
import { expectAccessible } from '../../test/axe';
import { fakeTracker, flush, gabriel, notFollowed } from '../../test/fakes';
import { render } from '../../test/render';
import { ToastProvider } from '../../lib/toast';
import { SharedRecipeList } from '../shared/SharedRecipeList';
import { listsChipText } from '../../lib/recipe-lists';
import { AddToListSheet } from './AddToListSheet';
import { ListSettingsSheet } from './ListSettingsSheet';
import { NewListSheet } from './NewListSheet';
import { RecipeListPage } from './RecipeListPage';

vi.mock('react-native', async (actual) => ({ ...(await actual<typeof import('react-native')>()), useWindowDimensions: () => ({ width: 390, height: 844, scale: 2, fontScale: 1 }) }));
vi.mock('expo-linking', () => ({ createURL: (p: string) => `ourcocon://${p}` }));
vi.mock('expo-clipboard', () => ({ setStringAsync: vi.fn() }));

afterEach(cleanup);

const recipe = (id: string, name: string, over: Partial<RecipeListItem> = {}): RecipeListItem => ({
  id,
  name,
  description: null,
  serves: 6,
  total_minutes: 70,
  cuisine: null,
  best_months: [],
  photo_path: null,
  created_by: gabriel.user_id,
  source: 'app',
  source_text: null,
  followed_from: null, followed_maker: null, saved_from: null,
  stepCount: 4,
  created_at: '2026-12-30T10:00:00Z',
  ingredientNames: [],
  variantCount: 0,
  ...over,
});
const quiche = recipe('r1', 'Leek quiche', { variantCount: 2, source_text: 'La Cuisine de Mamie' });
const soup = recipe('r2', 'Tomato soup', { ingredientNames: ['Lentils'] });
const tart = recipe('r3', 'Apple tart');
const all = [quiche, soup, tart];

const list: StoredList = {
  id: '00000000-0000-4000-8000-000000000001',
  type: 'recipe',
  name: 'Weeknight dinners',
  visibility: 'family',
  body: '',
  settings: {},
  edited_by: gabriel.user_id,
  edited_at: '2026-12-30T10:00:00Z',
  edited_via_link: false,
  ...notFollowed,
  created_by: gabriel.user_id,
  created_at: '2026-12-30T10:00:00Z',
  source: 'app',
};

describe('New list, Recipes (FR-003–FR-005)', () => {
  function open(over: Partial<Parameters<typeof NewListSheet>[0]> = {}) {
    const onCreateRecipes = vi.fn(async () => true);
    const onCreate = vi.fn(async () => undefined);
    render(<NewListSheet online initialType="recipe" recipes={{ list: all, photoUrls: {} }} onCreate={onCreate} onCreateRecipes={onCreateRecipes} onClose={vi.fn()} {...over} />, { wrapper: ToastProvider });
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Our cookbook' } });
    return { onCreateRecipes, onCreate };
  }

  it('SC-001: Select all, Next, and the switch is on by itself; one call creates it', async () => {
    const { onCreateRecipes, onCreate } = open();
    expect(screen.queryByText('Who sees it')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Choose recipes' }));
    await flush();
    expect(screen.getByText('0 of 3 selected')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Select all' }));
    expect(screen.getByText('All 3 selected')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Deselect all' })).toBeTruthy();
    await expectAccessible();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await flush();
    const auto = screen.getByRole('switch', { name: 'Add new recipes automatically' });
    expect(auto.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Create list' }));
    await flush();
    expect(onCreateRecipes).toHaveBeenCalledWith('Our cookbook', { recipeIds: ['r1', 'r2', 'r3'], autoAdd: true });
    expect(onCreate).not.toHaveBeenCalled();
  });

  it('some of them: the switch starts off; Select all while searching ticks only what shows', async () => {
    const { onCreateRecipes } = open();
    fireEvent.click(screen.getByRole('button', { name: 'Choose recipes' }));
    await flush();
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'lentils' } });
    expect(screen.queryByText('Leek quiche')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Select all' }));
    expect(screen.getByText('1 of 3 selected')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await flush();
    expect(screen.getByRole('switch').getAttribute('aria-checked')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: 'Create list' }));
    await flush();
    expect(onCreateRecipes).toHaveBeenCalledWith('Our cookbook', { recipeIds: ['r2'], autoAdd: false });
  });

  it('works with nothing ticked, and keeps the ticks when it couldn’t save', async () => {
    const onCreateRecipes = vi.fn(async () => false);
    open({ onCreateRecipes });
    fireEvent.click(screen.getByRole('button', { name: 'Choose recipes' }));
    await flush();
    fireEvent.click(screen.getByRole('checkbox', { name: /Leek quiche/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Create list' }));
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await flush();
    expect(screen.getByText('1 of 3 selected')).toBeTruthy();
    fireEvent.click(screen.getByRole('checkbox', { name: /Leek quiche/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await flush();
    expect(screen.getByRole('button', { name: 'Create list' }).getAttribute('aria-disabled')).not.toBe('true');
  });

  it('from a recipe: that one is ticked already (FR-009)', async () => {
    open({ recipes: { list: all, photoUrls: {}, initial: 'r3' } });
    fireEvent.click(screen.getByRole('button', { name: 'Choose recipes' }));
    await flush();
    expect(screen.getByRole('checkbox', { name: /Apple tart/ }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByText('1 of 3 selected')).toBeTruthy();
  });
});

describe('The list’s page (FR-007)', () => {
  function page(over: Partial<Parameters<typeof RecipeListPage>[0]> = {}) {
    const props = { list, recipes: all, photoUrls: {}, members: [gabriel], onRetry: vi.fn(), tracker: fakeTracker(), online: true, onBack: vi.fn(), onShare: vi.fn(), onSettings: vi.fn(), onOpen: vi.fn(), onChoose: vi.fn(), ...over };
    render(<RecipeListPage {...props} />);
    return props;
  }
  it('its name, how many, the rows as on the Recipes tab, and Choose recipes', async () => {
    const props = page();
    expect(screen.getByRole('heading', { name: 'Weeknight dinners' })).toBeTruthy();
    expect(screen.getByText('3 recipes')).toBeTruthy();
    expect(screen.getByText('1 h 10 · Serves 6 · 2 variants')).toBeTruthy();
    expect(screen.getByText('La Cuisine de Mamie')).toBeTruthy();
    fireEvent.click(screen.getByRole('link', { name: /Leek quiche/ }));
    expect(props.onOpen).toHaveBeenCalledWith('r1');
    fireEvent.click(screen.getByRole('button', { name: 'Choose recipes' }));
    expect(props.onChoose).toHaveBeenCalledOnce();
    await expectAccessible();
  });
  it('spec 115: a public list says so, with how many families follow it', () => {
    page({ list: { ...list, public: true }, followers: 4 });
    expect(screen.getByText('3 recipes · Public · 4 families follow')).toBeTruthy();
  });
  it('searches names and ingredients', () => {
    page();
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'lentil' } });
    expect(screen.getByText('Tomato soup')).toBeTruthy();
    expect(screen.queryByText('Leek quiche')).toBeNull();
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'sushi' } });
    expect(screen.getByText('No recipes match “sushi”.')).toBeTruthy();
  });
  it('empty, and offline', () => {
    page({ recipes: [], online: false });
    expect(screen.getByText('No recipes in this list yet.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Choose recipes' }).getAttribute('aria-disabled')).toBe('true');
  });
});

it('List settings: the switch, no Who sees it (FR-008)', async () => {
  const onChange = vi.fn(async () => undefined);
  render(<ListSettingsSheet list={list} me={gabriel.user_id} online onClose={vi.fn()} onEdit={vi.fn()} onChange={onChange} onDelete={vi.fn()} />, { wrapper: ToastProvider });
  expect(screen.queryByText('Who sees it')).toBeNull();
  expect(screen.getByRole('button', { name: 'Delete list' })).toBeTruthy();
  fireEvent.click(screen.getByRole('switch', { name: 'Add new recipes automatically' }));
  await flush();
  expect(onChange).toHaveBeenCalledWith({ auto_add: true });
  expect(screen.queryByText(/they’ll be public too/)).toBeNull();
  cleanup();
  render(<ListSettingsSheet list={{ ...list, public: true }} me={gabriel.user_id} online onClose={vi.fn()} onEdit={vi.fn()} onChange={onChange} onDelete={vi.fn()} />, { wrapper: ToastProvider });
  expect(screen.getByText(/This list is public, so they’ll be public too\.$/)).toBeTruthy();
});

describe('From a recipe (FR-009)', () => {
  it('the chip says where it is', () => {
    expect(listsChipText([]).label).toBe('Add to a list');
    expect(listsChipText(['Weeknight dinners'])).toEqual({ label: 'Weeknight dinners', a11y: 'In the list Weeknight dinners. Change its lists' });
    expect(listsChipText(['Weeknight dinners', 'Our cookbook']).label).toBe('In 2 lists');
  });

  it('Add, then Added takes it out again', async () => {
    const onChange = vi.fn(async () => true);
    const props = { title: 'Add to a list', lead: 'Leek quiche', leading: null, kind: 'recipe' as const, countText: (n: number) => `${n} recipes`, lists: [list], counts: new Map([[list.id, 14]]), inLists: new Set<string>(), onChange, onNewList: vi.fn(), onClose: vi.fn(), online: true };
    render(<AddToListSheet {...props} />);
    expect(screen.getByText('14 recipes')).toBeTruthy();
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Add to Weeknight dinners' })));
    expect(onChange).toHaveBeenLastCalledWith(list, true);
    expect(screen.getByText('15 recipes')).toBeTruthy();
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Added to Weeknight dinners' })));
    expect(onChange).toHaveBeenLastCalledWith(list, false);
    expect(screen.getByText('14 recipes')).toBeTruthy();
    // Movie lists' hint isn't about recipes.
    expect(screen.queryByText(/Lists you follow/)).toBeNull();
    await expectAccessible();
  });
});

it('the shared page: view only, no author, a row opens the recipe (FR-012)', async () => {
  const shared: SharedRecipeListResponse = {
    type: 'recipe',
    name: 'Weeknight dinners',
    shared_by: ['Gabriel', 'Eva'],
    can_edit: false,
    access: 'look',
    duration: 'none',
    expires_at: null,
    recipes: [{ id: 'r1', name: 'Leek quiche', total_minutes: 70, serves: 6, variant_count: 2, from: null, photo: null }],
  };
  const onOpen = vi.fn();
  const { container } = render(<SharedRecipeList list={shared} use24h onOpen={onOpen} onEdit={vi.fn()} />, { wrapper: ToastProvider });
  expect(screen.queryByRole('button', { name: /More for/ })).toBeNull();
  expect(screen.getByText('Shared by Gabriel & Eva')).toBeTruthy();
  expect(screen.getByText('1 recipe')).toBeTruthy();
  const row = within(container).getByRole('link', { name: /Leek quiche/ });
  expect(row.textContent).toBe('Leek quiche1 h 10 · Serves 6 · 2 variants');
  fireEvent.click(row);
  expect(onOpen).toHaveBeenCalledWith('r1');
  await expectAccessible();
});

it('spec 120: with Edit, takes a recipe off the list with Undo, and says whose another cocon’s is', async () => {
  const shared: SharedRecipeListResponse = {
    type: 'recipe',
    name: 'Weeknight dinners',
    shared_by: ['Gabriel'],
    can_edit: false,
    access: 'edit',
    duration: 'none',
    expires_at: null,
    recipes: [{ id: 'r1', name: 'Tagine', total_minutes: 90, serves: 4, variant_count: 0, from: 'The Martins', photo: null }],
  };
  const onEdit = vi.fn().mockResolvedValue('ok');
  const onAddRecipes = vi.fn();
  render(<SharedRecipeList list={shared} use24h onOpen={vi.fn()} onEdit={onEdit} onAddRecipes={onAddRecipes} />, { wrapper: ToastProvider });
  expect(screen.getByText('You can edit')).toBeTruthy();
  expect(screen.getByText('From The Martins')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Add your recipes' }));
  expect(onAddRecipes).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole('button', { name: 'More for Tagine' }));
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Remove from the list' }));
  await waitFor(() => expect(onEdit).toHaveBeenCalledWith({ op: 'recipe_remove', recipe: 'r1' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
  await waitFor(() => expect(onEdit).toHaveBeenCalledWith({ op: 'recipe_restore', recipe: 'r1' }));
  await expectAccessible();
});
