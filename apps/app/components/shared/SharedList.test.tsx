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
  duration: 'none',
  expires_at: null,
  body: 'Before Sunday\n- [ ] Gutters\n- [x] Bulbs',
  version: '0123456789abcdef0123456789abcdef',
  ...over,
});

function setup(over: Partial<SharedListProps> = {}) {
  const props: SharedListProps = {
    address: 'app.ourcocon.com/l/k7Hq2m',
    load: { kind: 'shared', list: list() },
    use24h: true,
    onRetry: vi.fn(),
    onTick: vi.fn<SharedListProps['onTick']>().mockResolvedValue('ok'),
    ...over,
  };
  render(<SharedList {...props} />, { wrapper: ToastProvider });
  return props;
}

describe('A shared list', () => {
  it('FR-006: the address pill, who shared it, the list, the footer', async () => {
    setup();
    expect(screen.getByLabelText('Page address: app.ourcocon.com/l/k7Hq2m')).toBeTruthy();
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
    const onTick = vi.fn<SharedListProps['onTick']>().mockResolvedValueOnce('read_only').mockResolvedValueOnce('moved').mockResolvedValueOnce('too_many');
    setup({ onTick });
    await act(async () => fireEvent.click(screen.getByRole('checkbox', { name: /Gutters/ })));
    expect(screen.getByText('The list is view only now.')).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole('checkbox', { name: /Gutters/ })));
    expect(screen.getByText('The list just changed. Tick again.')).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole('checkbox', { name: /Gutters/ })));
    expect(screen.getByText('Too many changes for now. Try again later.')).toBeTruthy();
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
