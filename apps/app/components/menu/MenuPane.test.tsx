// Spec 101 FR-002, FR-003 (design/ui/OC-MenuSettings.md › Split view): the Menu beside a settings page
// from 960. The same groups and rows as the tab without their details, counts on AI assistants,
// Family and Recently deleted, To-dos and Timers only, and the open page's row marked.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { fakeTracker } from '../../test/fakes';
import { MenuPane, type MenuPaneProps } from './MenuScreen';
import { expectAccessible } from '../../test/axe';

afterEach(cleanup);

function setup(over: Partial<MenuPaneProps> = {}) {
  const props: MenuPaneProps = {
    details: { calendar: '3 today', recipes: '48 recipes', groceries: '7 to buy', timers: 'None running', reminders: '2 to do' },
    me: { name: 'Gabriel', initial: 'G', color: 'sky' },
    othersWithApp: ['Eva'],
    familyName: 'The Demanges',
    memberNames: ['Gabriel', 'Eva', 'James'],
    connected: 2,
    calendars: 2,
    deleted: 1,
    displayDetail: 'English · metric · Paris time',
    kitchenDetail: 'Europe stores · scale · screen on',
    planDetail: { text: 'Free until January 3' },
    version: '1.4.0',
    tracker: fakeTracker(),
    onNavigate: vi.fn(),
    onOpenUrl: vi.fn(),
    current: 'notifications',
    ...over,
  };
  render(<MenuPane {...props} />);
  return props;
}

const region = (name: string) => screen.getByRole('region', { name });
const rows = (name: string) => within(region(name)).getAllByRole('link').map((l) => l.textContent);

describe('Menu pane (spec 101)', () => {
  it('FR-002: rows without details, counts on AI assistants, Family and Recently deleted, To-dos and Timers only', async () => {
    setup();
    expect(screen.getByRole('navigation', { name: 'Menu' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Gabriel, Your account' })).toBeTruthy();
    const apps = screen.getByRole('navigation', { name: 'Apps' });
    expect(within(apps).getAllByRole('link').map((l) => l.getAttribute('aria-label'))).toEqual(['To-dos, 2 to do', 'Timers, None running']);
    expect(rows('Just for you')).toEqual(['Notifications', 'Language & display', 'AI assistants2', 'Connected calendars']);
    expect(rows('Whole family')).toEqual(['Family3', 'Times of day', 'Kitchen & shopping']);
    expect(rows('Our Cocon')).toEqual(['Plan', 'Help & feedback', 'Recently deleted1']);
    // No hints and no details beside the page.
    expect(screen.queryByText('Changes things for everyone in your Cocon.')).toBeNull();
    expect(screen.queryByText('Free until January 3')).toBeNull();
    await expectAccessible();
  });

  it('FR-003: the open page\'s row is marked, and only it', () => {
    setup({ current: 'kitchen' });
    const marked = screen.getAllByRole('link').filter((l) => l.getAttribute('aria-current') === 'page');
    expect(marked.map((l) => l.textContent)).toEqual(['Kitchen & shopping']);
  });

  it('marks Your account on its page', () => {
    setup({ current: 'account' });
    expect(screen.getByRole('link', { name: 'Gabriel, Your account' }).getAttribute('aria-current')).toBe('page');
  });

  it('a row opens its page and tracks the split layout; Help & feedback too (spec 103)', () => {
    const { onNavigate, tracker } = setup();
    fireEvent.click(screen.getByRole('link', { name: /^Kitchen & shopping/ }));
    expect(onNavigate).toHaveBeenLastCalledWith('/settings/kitchen');
    expect(tracker.track).toHaveBeenLastCalledWith('menu_row_opened', { row: 'kitchen', scope: 'family', layout: 'split' });
    fireEvent.click(screen.getByRole('link', { name: /^Help & feedback/ }));
    expect(onNavigate).toHaveBeenLastCalledWith('/settings/help');
    expect(tracker.track).toHaveBeenLastCalledWith('menu_row_opened', { row: 'help', scope: 'other', layout: 'split' });
    fireEvent.click(screen.getByRole('link', { name: 'Timers, None running' }));
    expect(onNavigate).toHaveBeenLastCalledWith('/timers');
    expect(tracker.track).toHaveBeenLastCalledWith('menu_app_opened', { app: 'timers' });
  });

  it('shows the Admin group to the app admin', () => {
    setup({ admin: true, current: 'admin' });
    expect(rows('Admin')).toEqual(['Family check-ins', 'Free plans']);
  });
});
