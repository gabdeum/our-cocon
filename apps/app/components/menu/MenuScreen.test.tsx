// Spec 100 (design/ui/OC-MenuSettings.md › Menu): your account, Apps, then settings grouped by who
// they change (Just for you, Whole family, Our Cocon, Admin), and where each goes. Replaces spec 029's
// Apps-then-Settings layout.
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
    me: { name: 'Gabriel', initial: 'G', color: 'sky' },
    othersWithApp: ['Eva'],
    familyName: 'The Demanges',
    memberNames: ['Gabriel', 'Eva', 'James'],
    connected: 2,
    calendars: 1,
    deleted: 1,
    quietAtNight: true,
    displayDetail: 'English · metric · Paris time',
    kitchenDetail: 'Europe stores · scale · screen on',
    planDetail: { text: 'Free until January 3' },
    version: '1.4.0',
    tracker: fakeTracker(),
    onNavigate: vi.fn(),
    onOpenUrl: vi.fn(),
    ...over,
  };
  render(<MenuScreen {...props} />);
  return props;
}

const region = (name: string) => screen.getByRole('region', { name });
const rows = (name: string) => within(region(name)).getAllByRole('link').map((l) => l.textContent);

describe('Menu (spec 100, OC-MenuSettings)', () => {
  it('FR-001: the profile card, Apps 3 across in order, then the groups with their rows and hints', async () => {
    setup();
    expect(screen.getAllByRole('heading').map((h) => h.textContent)).toEqual(['Menu', 'Apps', 'Just for you', 'Whole family', 'Our Cocon']);
    expect(screen.getByRole('link', { name: 'Gabriel, Your account' })).toBeTruthy();
    const apps = screen.getByRole('navigation', { name: 'Apps' });
    expect(within(apps).getAllByRole('link').map((l) => l.getAttribute('aria-label'))).toEqual([
      'Calendar, 3 today',
      'To-dos, 2 to do',
      'Recipes, 48 recipes',
      'Groceries, 7 to buy',
      'Timers, None running',
    ]);
    expect(rows('Just for you')).toEqual([
      'NotificationsTimers, plans, to-dos · quiet at night',
      'Language & displayEnglish · metric · Paris time',
      'AI assistants2 connected',
      'Connected calendars1 calendar',
    ]);
    expect(within(region('Just for you')).getByText('Only changes the app for you. Eva keeps their own.')).toBeTruthy();
    expect(rows('Whole family')).toEqual([
      'FamilyThe Demanges · Gabriel, Eva, James',
      'Times of dayMorning, lunch, evening…',
      'Kitchen & shoppingEurope stores · scale · screen on',
    ]);
    expect(within(region('Whole family')).getByText('Changes things for everyone in your Cocon.')).toBeTruthy();
    expect(rows('Our Cocon')).toEqual(['PlanFree until January 3', 'Help & feedbackQuestions, problems, ideas', 'Recently deleted1 item']);
    expect(screen.queryByRole('region', { name: 'Admin' })).toBeNull();
    expect(screen.getByText('Our Cocon 1.4.0')).toBeTruthy();
    // Spec 030 SC-001.
    await expectAccessible();
  });

  it('SC-001: every tile and row opens its page, and says which and whom it changes', () => {
    const { onNavigate, onOpenUrl, tracker } = setup();
    const go = (name: RegExp) => {
      fireEvent.click(screen.getByRole('link', { name }));
      return (onNavigate as ReturnType<typeof vi.fn>).mock.lastCall?.[0];
    };
    expect(go(/^Gabriel, Your account/)).toBe('/settings/account');
    expect(tracker.track).toHaveBeenLastCalledWith('menu_row_opened', { row: 'account', scope: 'you', layout: 'stack' });
    expect(go(/^Calendar, 3 today/)).toBe('/calendar');
    expect(tracker.track).toHaveBeenLastCalledWith('menu_app_opened', { app: 'calendar' });
    expect(go(/^To-dos, 2 to do/)).toBe('/reminders');
    expect(go(/^Timers/)).toBe('/timers');
    const pages: [RegExp, string, string, 'you' | 'family' | 'other'][] = [
      [/^Notifications/, '/settings/notifications', 'notifications', 'you'],
      [/^Language & display/, '/settings/display', 'display', 'you'],
      [/^AI assistants/, '/settings/ai', 'ai', 'you'],
      [/^Connected calendars/, '/settings/connected-calendars', 'calendars', 'you'],
      [/^Family/, '/settings/family', 'family', 'family'],
      [/^Times of day/, '/settings/times', 'times', 'family'],
      [/^Kitchen & shopping/, '/settings/kitchen', 'kitchen', 'family'],
      [/^Plan/, '/settings/plan', 'plan', 'family'],
      [/^Recently deleted/, '/settings/deleted', 'deleted', 'other'],
    ];
    for (const [name, href, row, scope] of pages) {
      expect(go(name)).toBe(href);
      expect(tracker.track).toHaveBeenLastCalledWith('menu_row_opened', { row, scope, layout: 'stack' });
    }
    // Until spec 103's page: the website's support page, in the browser.
    fireEvent.click(screen.getByRole('link', { name: /^Help & feedback/ }));
    expect(onOpenUrl).toHaveBeenLastCalledWith('https://ourcocon.com/support');
    expect(tracker.track).toHaveBeenLastCalledWith('menu_row_opened', { row: 'help', scope: 'other', layout: 'stack' });
    fireEvent.click(screen.getByRole('link', { name: 'Privacy' }));
    expect(onOpenUrl).toHaveBeenLastCalledWith('https://ourcocon.com/privacy');
    fireEvent.click(screen.getByRole('link', { name: 'Terms' }));
    expect(onOpenUrl).toHaveBeenLastCalledWith('https://ourcocon.com/terms');
  });

  it('Spec 083 and 095: only app admins see the Admin group', () => {
    setup();
    expect(screen.queryByRole('link', { name: /^Family check-ins/ })).toBeNull();
    cleanup();
    const { onNavigate, tracker } = setup({ admin: true });
    expect(rows('Admin')).toEqual(['Family check-insAdmin', 'Free plansAdmin']);
    expect(within(region('Admin')).getByText('Only app admins see this group.')).toBeTruthy();
    fireEvent.click(screen.getByRole('link', { name: /^Family check-ins/ }));
    expect(onNavigate).toHaveBeenLastCalledWith('/settings/admin-checkins');
    expect(tracker.track).toHaveBeenLastCalledWith('menu_row_opened', { row: 'admin', scope: 'other', layout: 'stack' });
    fireEvent.click(screen.getByRole('link', { name: /^Free plans/ }));
    expect(onNavigate).toHaveBeenLastCalledWith('/settings/admin-free-plans');
  });

  it('States: alone in the family, nothing connected, no calendars, empty bin, quiet hours off, free period ended', () => {
    setup({ othersWithApp: [], connected: 0, calendars: 0, deleted: 0, quietAtNight: false, planDetail: { text: 'Free period ended', tone: 'warn' } });
    expect(screen.getByText('Only changes the app for you.')).toBeTruthy();
    expect(screen.getByText('Not connected')).toBeTruthy();
    expect(screen.getByText('None yet')).toBeTruthy();
    expect(screen.getByText('Empty')).toBeTruthy();
    expect(screen.getByRole('link', { name: /^Notifications/ }).textContent).toBe('NotificationsTimers, plans, to-dos');
    expect(screen.getByRole('link', { name: /^Plan/ }).textContent).toBe('PlanFree period ended');
  });

  it('Spec 046: Notifications reads "Off" when they are off in iPhone Settings', () => {
    setup({ notificationsOff: true });
    expect(screen.getByRole('link', { name: /^Notifications/ }).textContent).toBe('NotificationsOff');
  });

  it('two others with the app: both named in the hint', () => {
    setup({ othersWithApp: ['Eva', 'Léa'] });
    expect(screen.getByText('Only changes the app for you. Eva and Léa keep their own.')).toBeTruthy();
  });
});

describe('Menu in French (spec 076)', () => {
  afterEach(() => setLanguage('en'));

  it('SC-001: every word is French', () => {
    setLanguage('fr');
    setup({ details: { timers: 'Aucun en cours' }, displayDetail: 'Français · métrique · heure de Paris' });
    expect(screen.getAllByRole('heading').map((h) => h.textContent)).toEqual(['Menu', 'Apps', 'Rien que pour vous', 'Toute la famille', 'Our Cocon']);
    expect(screen.getByRole('link', { name: /^Langue et affichage/ }).textContent).toBe('Langue et affichageFrançais · métrique · heure de Paris');
    expect(screen.queryByText('Recently deleted')).toBeNull();
  });
});
