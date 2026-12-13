// Spec 099 FR-002 (design/ui/connected-calendars-ui.md › Connected calendars screen).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ToastProvider } from '../../lib/toast';
import { alex, fakeTracker, gabriel, mia, outgoingCalendar as outgoing } from '../../test/fakes';
import { expectAccessible } from '../../test/axe';
import { ConnectedCalendars, type ConnectedCalendarsProps } from './ConnectedCalendars';

vi.mock('expo-linking', () => ({ createURL: (p: string) => `ourcocon://${p}` }));
vi.mock('expo-clipboard', () => ({ setStringAsync: vi.fn() }));

afterEach(cleanup);

const token = 'c'.repeat(43);

function setup(over: Partial<ConnectedCalendarsProps> = {}) {
  const props: ConnectedCalendarsProps = {
    calendars: [],
    members: [gabriel, alex, mia],
    myMemberId: gabriel.id,
    onNew: vi.fn(),
    onOpen: vi.fn(),
    onRetry: vi.fn(),
    onBack: vi.fn(),
    copy: vi.fn().mockResolvedValue(true),
    feedBase: 'http://localhost:8787',
    tracker: fakeTracker(),
    ...over,
  };
  render(<ConnectedCalendars {...props} />, { wrapper: ToastProvider });
  return props;
}

describe('Connected calendars', () => {
  it('empty: says what it does and offers New calendar', async () => {
    const p = setup();
    expect(screen.getByText('See your Cocon plans in Google, Outlook or Apple Calendar.')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Send your plans to your other calendar' })).toBeTruthy();
    expect(screen.getByText('Pick whose plans to include, then add one link to Google, Outlook or Apple Calendar.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'New calendar' }));
    expect(p.onNew).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Back to Menu' }));
    expect(p.onBack).toHaveBeenCalledOnce();
    await expectAccessible();
  });

  it("lists each calendar with who it includes, opens it, and copies its link", async () => {
    const second = outgoing({ id: '00000000-0000-4000-8000-000000000002', name: 'Kids', people_member_ids: [alex.id, mia.id], include_everyone: false, include_others: true });
    const p = setup({ calendars: [outgoing(), second] });
    expect(screen.getByText('Me, Everyone')).toBeTruthy();
    expect(screen.getByText('Alex, Mia, Other')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Kids/ }));
    expect(p.onOpen).toHaveBeenCalledWith(second.id);

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Copy link: Kids' })));
    expect(p.copy).toHaveBeenCalledWith(`http://localhost:8787/${token}.ics`);
    expect(p.tracker.track).toHaveBeenCalledWith('outgoing_calendar_link_copied', { provider: 'other', screen: 'list' });
    expect(screen.getByText('Link copied')).toBeTruthy();
    await expectAccessible();
  });

  it("says to press and hold when copying fails", async () => {
    setup({ calendars: [outgoing()], copy: vi.fn().mockRejectedValue(new Error('no clipboard')) });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Copy link: Cocon – Martin' })));
    expect(screen.getByText("Couldn't copy. Press and hold the link to copy it.")).toBeTruthy();
  });

  it('a failed load can be tried again', () => {
    const p = setup({ calendars: new Error('offline') });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(p.onRetry).toHaveBeenCalledOnce();
  });
});
