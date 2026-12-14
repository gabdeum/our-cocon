// AppTile (spec 029, OC-Menu): a part of the app in the Menu's Apps, in a grid of two that wraps.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { AppGrid } from './AppTile';

afterEach(cleanup);

describe('AppGrid', () => {
  it('is a navigation of links named by app and detail, two per row', () => {
    const onPress = vi.fn();
    const app = (key: string, name: string, detail: string) => ({ key, icon: 'calendar' as const, name, detail, onPress: () => onPress(key) });
    render(<AppGrid label="Apps" apps={[app('calendar', 'Calendar', '3 today'), app('recipes', 'Recipes', '48 recipes'), app('timers', 'Timers', 'None running')]} />);
    const nav = screen.getByRole('navigation', { name: 'Apps' });
    expect(within(nav).getAllByRole('link').map((l) => l.getAttribute('aria-label'))).toEqual(['Calendar, 3 today', 'Recipes, 48 recipes', 'Timers, None running']);
    fireEvent.click(screen.getByRole('link', { name: 'Timers, None running' }));
    expect(onPress).toHaveBeenCalledWith('timers');
    // A third app starts a new row; it keeps half the width: its slot and the empty one are alike.
    expect(nav.children).toHaveLength(2);
    const [full, last] = [...nav.children].map((r) => [...r.children]);
    expect(last).toHaveLength(2);
    expect(last?.[1]?.children).toHaveLength(0);
    expect(new Set([...(full ?? []), ...(last ?? [])].map((s) => s.className)).size).toBe(1);
  });

  it('keeps a fixed number of columns when asked (the Menu: 3 from compact, spec 100)', () => {
    const app = (key: string) => ({ key, icon: 'calendar' as const, name: key, detail: '', onPress: () => undefined });
    render(<AppGrid label="Apps" columns={3} apps={['a', 'b', 'c', 'd', 'e'].map(app)} />);
    const rows = [...screen.getByRole('navigation', { name: 'Apps' }).children];
    expect(rows.map((r) => r.children.length)).toEqual([3, 3]);
  });

  it('has small tiles for the Menu pane (spec 101), still links named by app and detail', () => {
    render(<AppGrid label="Apps" size="sm" columns={2} apps={[{ key: 'reminders', icon: 'check', name: 'To-dos', detail: '2 to do', onPress: () => undefined }, { key: 'timers', icon: 'timer', name: 'Timers', detail: 'None running', onPress: () => undefined }]} />);
    expect(screen.getByRole('link', { name: 'To-dos, 2 to do' })).toBeTruthy();
    expect(screen.getAllByRole('link')).toHaveLength(2);
  });
});
