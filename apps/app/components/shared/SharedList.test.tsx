// Spec 106 FR-006, FR-007 and SC-001 on a shared list's public page (design/ui/OC-Lists.md › Sharing).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { SharedListResponse } from '@cocon/schemas';
import { ToastProvider } from '../../lib/toast';
import { SharedList, type SharedListProps } from './SharedList';
import { expectAccessible } from '../../test/axe';

vi.mock('react-native', async (actual) => ({ ...(await actual<typeof import('react-native')>()), useWindowDimensions: () => ({ width: 390, height: 844, scale: 2, fontScale: 1 }) }));
vi.mock('expo-linking', () => ({ createURL: (p: string) => `ourcocon://${p}` }));
vi.mock('expo-clipboard', () => ({ setStringAsync: vi.fn() }));

afterEach(() => cleanup());

const list = (over: Partial<SharedListResponse> = {}): SharedListResponse => ({
  type: 'classic',
  name: 'Weekend jobs',
  shared_by: ['Gabriel', 'Eva'],
  can_edit: true,
  access: 'tick',
  duration: 'none',
  expires_at: null,
  body: 'Before Sunday\n- [ ] Gutters\n- [x] Bulbs',
  version: '0123456789abcdef0123456789abcdef',
  ...over,
});

function setup(over: Partial<SharedListProps> = {}) {
  const props: SharedListProps = {
    load: { kind: 'shared', list: list() },
    use24h: true,
    onRetry: vi.fn(),
    onTick: vi.fn<SharedListProps['onTick']>().mockResolvedValue('ok'),
    onEdit: vi.fn<SharedListProps['onEdit']>().mockResolvedValue('ok'),
    copy: vi.fn<SharedListProps['copy']>().mockResolvedValue(true),
    ...over,
  };
  const view = render(<SharedList {...props} />, { wrapper: ToastProvider });
  return { ...props, again: (load: SharedListProps['load']) => view.rerender(<SharedList {...props} load={load} />) };
}

describe('A shared list', () => {
  it('FR-006: who shared it, the list, the footer (no address pill)', async () => {
    setup();
    expect(screen.queryByLabelText(/Page address/)).toBeNull();
    expect(screen.getByText('Shared by Gabriel & Eva')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Weekend jobs' })).toBeTruthy();
    expect(screen.getByText('Before Sunday')).toBeTruthy();
    // Until I stop: no date, but still how long.
    expect(screen.getByText('Shared until they stop sharing · Made with Our Cocon')).toBeTruthy();
    expect(screen.queryByText('View only')).toBeNull();
    await expectAccessible();
  });

  it('FR-007: a guest ticks and unticks boxes, line by line', async () => {
    const props = setup();
    await act(async () => fireEvent.click(screen.getByRole('checkbox', { name: /Gutters/ })));
    expect(props.onTick).toHaveBeenCalledWith(1, true);
    await act(async () => fireEvent.click(screen.getByRole('checkbox', { name: /Bulbs/ })));
    expect(props.onTick).toHaveBeenCalledWith(2, false);
  });

  it('view only: tagged, nothing to tick, and the footer says until when', () => {
    const props = setup({ load: { kind: 'shared', list: list({ can_edit: false, duration: 'today', expires_at: new Date(new Date().setHours(23, 59, 0, 0)).toISOString() }) } });
    expect(screen.getAllByText('View only').length).toBeGreaterThan(0);
    expect(screen.getByText('View only · shared until today at 23:59 · Made with Our Cocon')).toBeTruthy();
    fireEvent.click(screen.getByRole('checkbox', { name: /Gutters/ }));
    expect(props.onTick).not.toHaveBeenCalled();
  });

  it('says why a tick didn\'t land', async () => {
    const onTick = vi.fn<SharedListProps['onTick']>().mockResolvedValueOnce('read_only').mockResolvedValueOnce('moved').mockResolvedValueOnce('too_many').mockResolvedValueOnce('offline');
    setup({ onTick });
    await act(async () => fireEvent.click(screen.getByRole('checkbox', { name: /Gutters/ })));
    expect(screen.getByText('The list is view only now.')).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole('checkbox', { name: /Gutters/ })));
    expect(screen.getByText('The list just changed. Tick again.')).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole('checkbox', { name: /Gutters/ })));
    expect(screen.getByText('Too many changes for now. Try again later.')).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole('checkbox', { name: /Gutters/ })));
    expect(screen.getByText('You’re offline. Your change isn’t saved.')).toBeTruthy();
  });

  it('SC-001: a stopped, ended or Only me link reads "no longer shared"', () => {
    setup({ load: { kind: 'not_shared' } });
    expect(screen.getByRole('heading', { name: 'This list is no longer shared.' })).toBeTruthy();
    expect(screen.getByText('Ask the person who sent it for a new link.')).toBeTruthy();
    expect(screen.queryByText(/Shared by/)).toBeNull();
  });

  it('offers to try again when it can\'t load, and says it is loading', () => {
    const props = setup({ load: 'failed' });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(props.onRetry).toHaveBeenCalled();
    cleanup();
    setup({ load: undefined });
    expect(screen.getByRole('progressbar', { name: 'Loading the list' })).toBeTruthy();
  });

  it('an empty list says so', () => {
    setup({ load: { kind: 'shared', list: list({ body: '' }) } });
    expect(screen.getByText('The list is empty.')).toBeTruthy();
  });
});

describe('People with the link edit Notes (spec 117)', () => {
  const editable = (over: Partial<SharedListResponse> = {}) => list({ access: 'edit', ...over });
  const shared = (over: Partial<SharedListResponse> = {}): SharedListProps['load'] => ({ kind: 'shared', list: editable(over) });
  const click = (name: string) => act(async () => void fireEvent.click(screen.getByRole('button', { name })));
  const type = (text: string) => fireEvent.change(screen.getByRole('textbox', { name: 'List' }), { target: { value: text } });

  it('FR-003: tagged You can edit, and a line joins the checklist', async () => {
    const props = setup({ load: shared() });
    expect(screen.getByText('You can edit')).toBeTruthy();
    await expectAccessible();
    await click('Add to the checklist');
    fireEvent.change(screen.getByRole('textbox', { name: 'Add to the checklist' }), { target: { value: ' Hooks ' } });
    await click('Add to the checklist');
    expect(props.onEdit).toHaveBeenCalledWith({ op: 'add_line', line: 'Hooks' });
    expect((screen.getByRole('textbox', { name: 'Add to the checklist' }) as HTMLInputElement).value).toBe('');
  });

  it('keeps a line that couldn’t be added, even once its checklist is gone', async () => {
    const props = setup({ load: shared(), onEdit: vi.fn<SharedListProps['onEdit']>().mockResolvedValue('moved') });
    await click('Add to the checklist');
    fireEvent.change(screen.getByRole('textbox', { name: 'Add to the checklist' }), { target: { value: 'Hooks' } });
    await click('Add to the checklist');
    expect(screen.getByText('The list just changed. Try again.')).toBeTruthy();
    props.again(shared({ body: 'No boxes now' }));
    expect((screen.getByRole('textbox', { name: 'Add to the checklist' }) as HTMLInputElement).value).toBe('Hooks');
  });

  it('a ticking link has nothing pinned', () => {
    setup();
    expect(screen.queryByText('You can edit')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add to the checklist' })).toBeNull();
  });

  it('FR-003: Edit opens the text without the name, and saves it whole with the version it opened on', async () => {
    const props = setup({ load: shared() });
    await click('Edit');
    expect(screen.queryByRole('textbox', { name: 'List name' })).toBeNull();
    type('All new');
    // The list moves on under the editor: what was typed stays, and so does the version it started from.
    props.again(shared({ body: 'Theirs', version: 'f'.repeat(32) }));
    expect((screen.getByRole('textbox', { name: 'List' }) as HTMLTextAreaElement).value).toBe('All new');
    await click('Done');
    expect(props.onEdit).toHaveBeenCalledWith({ op: 'save', body: 'All new', version: '0123456789abcdef0123456789abcdef' });
    expect(screen.queryByRole('textbox', { name: 'List' })).toBeNull();
  });

  it('SC-003: the second to save is told, copies the text, then reloads', async () => {
    const props = setup({ load: shared(), onEdit: vi.fn<SharedListProps['onEdit']>().mockResolvedValue('moved') });
    await click('Edit');
    type('Mine');
    await click('Done');
    expect(screen.getByRole('alert').textContent).toBe('This list just changed. Copy your text, then reload.');
    expect(screen.getByRole('button', { name: 'Done' }).getAttribute('aria-disabled')).toBe('true');
    await act(async () => void fireEvent.click(screen.getByText('Copy my text')));
    expect(props.copy).toHaveBeenCalledWith('Mine');
    props.again(shared({ body: 'Theirs', version: 'f'.repeat(32) }));
    await act(async () => void fireEvent.click(screen.getByText('Reload')));
    expect((screen.getByRole('textbox', { name: 'List' }) as HTMLTextAreaElement).value).toBe('Theirs');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('editing turned off, or the link stopped, while typing: the text stays to copy', async () => {
    const props = setup({ load: shared() });
    await click('Edit');
    type('Half written');
    props.again({ kind: 'shared', list: list({ access: 'look', can_edit: false }) });
    expect(screen.getByText('You can only look at this list now.')).toBeTruthy();
    expect((screen.getByRole('textbox', { name: 'List' }) as HTMLTextAreaElement).value).toBe('Half written');
    props.again({ kind: 'not_shared' });
    expect(screen.getByRole('alert').textContent).toBe('This list is no longer shared.');
    await act(async () => void fireEvent.click(screen.getByText('Copy my text')));
    expect(props.copy).toHaveBeenCalledWith('Half written');
  });

  it('too many changes and offline say so, and keep the text', async () => {
    for (const [result, text] of [
      ['too_many', 'That’s a lot of changes. Try again in a while.'],
      ['offline', 'You’re offline. Your change isn’t saved.'],
    ] as const) {
      setup({ load: shared(), onEdit: vi.fn<SharedListProps['onEdit']>().mockResolvedValue(result) });
      await click('Edit');
      type('Mine');
      await click('Done');
      expect(screen.getByText(text)).toBeTruthy();
      expect((screen.getByRole('textbox', { name: 'List' }) as HTMLTextAreaElement).value).toBe('Mine');
      cleanup();
    }
  });
});
