// Spec 029 US1 and SC-001 (design/ui/OC-Menu.md): the Menu's Apps and Settings, and where each goes.
// Spec 046 adds Notifications after AI assistants (design/ui/OC-SettingsNotif.md › Menu row), spec 076
// Language after Notifications.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { fakeTracker } from '../../test/fakes';
import { setLanguage } from '../../strings';
import { MenuScreen, type MenuScreenProps } from './MenuScreen';
import { expectAccessible } from '../../test/axe';

afterEach(cleanup);

function setup(over: Partial<MenuScreenProps> = {}) {
  const props: MenuScreenProps = {
    details: { calendar: '3 today', recipes: '48 recipes', groceries: '7 to buy', timers: 'None running', reminders: '2 to do' },
    memberNames: ['Gabriel', 'Eva', 'James'],
    connected: 2,
    deleted: 1,
    tracker: fakeTracker(),
    onNavigate: vi.fn(),
    ...over,
  };
  render(<MenuScreen {...props} />);
  return props;
}

describe('Menu (OC-Menu)', () => {
  it('US1: the title, then Apps, then Settings, as drawn', async () => {
    setup();
    expect(screen.getAllByRole('heading').map((h) => h.textContent)).toEqual(['Menu', 'Apps', 'Settings']);
    const apps = screen.getByRole('navigation', { name: 'Apps' });
    expect(within(apps).getAllByRole('link').map((l) => l.getAttribute('aria-label'))).toEqual([
      'Calendar, 3 today',
      'Recipes, 48 recipes',
      'Groceries, 7 to buy',
      'Timers, None running',
      'To-dos, 2 to do',
    ]);
    const rows = screen.getAllByRole('link').filter((l) => !apps.contains(l)).map((l) => l.textContent);
    expect(rows).toEqual([
      'FamilyGabriel, Eva, James · your account',
      'AI assistants2 connected',
      'NotificationsTimers, plan reminders',
      'Language',
      'Plan',
      'CalendarYour view, times of day',
      'Connected calendars',
      'RecipesCooking defaults, units',
      'GroceriesWhere you shop, store sizes',
      'Recently deleted1 item',
    ]);
    // Spec 030 SC-001.
    await expectAccessible();
  });

  it('SC-001: every tile and row opens its screen, and says which', () => {
    const { onNavigate, tracker } = setup();
    const go = (name: RegExp) => {
      fireEvent.click(screen.getByRole('link', { name }));
      return (onNavigate as ReturnType<typeof vi.fn>).mock.lastCall?.[0];
    };
    expect(go(/^Calendar, 3 today/)).toBe('/calendar');
    expect(tracker.track).toHaveBeenLastCalledWith('menu_app_opened', { app: 'calendar' });
    expect(go(/^Recipes, 48/)).toBe('/recipes');
    expect(go(/^Groceries, 7/)).toBe('/groceries');
    expect(go(/^Timers/)).toBe('/timers');
    expect(tracker.track).toHaveBeenLastCalledWith('menu_app_opened', { app: 'timers' });
    expect(go(/^To-dos, 2 to do/)).toBe('/reminders');
    expect(tracker.track).toHaveBeenLastCalledWith('menu_app_opened', { app: 'reminders' });
    expect(go(/^Family/)).toBe('/settings/family');
    expect(tracker.track).toHaveBeenLastCalledWith('settings_row_opened', { row: 'family' });
    expect(go(/^AI assistants/)).toBe('/settings/ai');
    expect(go(/^Notifications/)).toBe('/settings/notifications');
    expect(tracker.track).toHaveBeenLastCalledWith('settings_row_opened', { row: 'notifications' });
    expect(go(/Your view, times of day/)).toBe('/settings/calendar');
    // Spec 099 FR-001.
    expect(go(/^Connected calendars/)).toBe('/settings/connected-calendars');
    expect(tracker.track).toHaveBeenLastCalledWith('settings_row_opened', { row: 'connected_calendars' });
    expect(go(/Cooking defaults/)).toBe('/settings/recipes');
    expect(go(/Where you shop/)).toBe('/settings/groceries');
    expect(go(/^Recently deleted/)).toBe('/settings/deleted');
    expect(tracker.track).toHaveBeenLastCalledWith('settings_row_opened', { row: 'deleted' });
  });

  it('Spec 083 SC-005: only the app admin has the Family check-ins row', () => {
    setup();
    expect(screen.queryByRole('link', { name: /^Family check-ins/ })).toBeNull();
    cleanup();
    const { onNavigate, tracker } = setup({ admin: true });
    fireEvent.click(screen.getByRole('link', { name: /^Family check-ins/ }));
    expect(onNavigate).toHaveBeenLastCalledWith('/settings/admin-checkins');
    expect(tracker.track).toHaveBeenLastCalledWith('settings_row_opened', { row: 'admin' });
  });

  it('Spec 095: Plan shows the state, warn once the free period ended; app admins also get Free plans', () => {
    const { onNavigate, tracker } = setup({ planDetail: { text: 'Free period ended', tone: 'warn' } });
    fireEvent.click(screen.getByRole('link', { name: /^Plan/ }));
    expect(screen.getByRole('link', { name: /^Plan/ }).textContent).toBe('PlanFree period ended');
    expect(onNavigate).toHaveBeenLastCalledWith('/settings/plan');
    expect(tracker.track).toHaveBeenLastCalledWith('settings_row_opened', { row: 'plan' });
    expect(screen.queryByRole('link', { name: /^Free plans/ })).toBeNull();
    cleanup();
    const admin = setup({ admin: true });
    fireEvent.click(screen.getByRole('link', { name: /^Free plans/ }));
    expect(admin.onNavigate).toHaveBeenLastCalledWith('/settings/admin-free-plans');
    expect(admin.tracker.track).toHaveBeenLastCalledWith('settings_row_opened', { row: 'admin_free_plans' });
  });

  it('States: nothing yet, all done, paused timers, no assistants, empty bin', () => {
    setup({ details: { calendar: 'Nothing today', recipes: 'No recipes yet', groceries: 'All done', timers: '2 paused' }, connected: 0, deleted: 0 });
    expect(screen.getByRole('link', { name: 'Timers, 2 paused' })).toBeTruthy();
    expect(screen.getByText('Not connected')).toBeTruthy();
    expect(screen.getByText('Empty')).toBeTruthy();
  });

  it('Spec 046: Notifications reads "Off" when they are off in iPhone Settings', () => {
    setup({ notificationsOff: true });
    expect(screen.getByRole('link', { name: /^Notifications/ }).textContent).toBe('NotificationsOff');
  });
});

describe('Menu in French (spec 076)', () => {
  afterEach(() => setLanguage('en'));

  it('SC-001: every word is French, and the Language row names the language', () => {
    setLanguage('fr');
    setup({ languageName: 'Français', details: { calendar: undefined, recipes: undefined, groceries: undefined, timers: 'Aucun en cours', reminders: undefined } });
    expect(screen.getAllByRole('heading').map((h) => h.textContent)).toEqual(['Menu', 'Apps', 'Réglages']);
    expect(screen.getByRole('link', { name: /^Langue/ }).textContent).toBe('LangueFrançais');
    expect(screen.queryByText('Recently deleted')).toBeNull();
  });
});
