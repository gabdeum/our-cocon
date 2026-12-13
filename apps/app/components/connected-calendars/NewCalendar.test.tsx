// Spec 099 FR-003–FR-006 (design/ui/connected-calendars-ui.md › Create flow).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ToastProvider } from '../../lib/toast';
import { alex, fakeTracker, gabriel, mia } from '../../test/fakes';
import { expectAccessible } from '../../test/axe';
import { NewCalendar, type NewCalendarProps } from './NewCalendar';

vi.mock('expo-linking', () => ({ createURL: (p: string) => `ourcocon://${p}` }));
vi.mock('expo-clipboard', () => ({ setStringAsync: vi.fn() }));

afterEach(cleanup);

const token = 'd'.repeat(43);

function setup(over: Partial<NewCalendarProps> = {}) {
  const props: NewCalendarProps = {
    familyName: 'Martin',
    members: [gabriel, alex, mia],
    myMemberId: gabriel.id,
    onCreate: vi.fn().mockResolvedValue({ id: '00000000-0000-4000-8000-000000000001', token }),
    onClose: vi.fn(),
    copy: vi.fn().mockResolvedValue(true),
    openUrl: vi.fn().mockResolvedValue(true),
    feedBase: 'https://cal.ourcocon.com',
    tracker: fakeTracker(),
    ...over,
  };
  render(<NewCalendar {...props} />, { wrapper: ToastProvider });
  return props;
}

const next = () => fireEvent.click(screen.getByRole('button', { name: 'Next' }));
const tick = (name: RegExp) => fireEvent.click(screen.getByRole('checkbox', { name }));
const checked = (name: RegExp) => screen.getByRole('checkbox', { name }).getAttribute('aria-checked');

describe('New calendar', () => {
  it('step 1: the name is prefilled, and an empty one can’t go on', async () => {
    setup();
    expect(screen.getByRole('heading', { name: 'Name your calendar' })).toBeTruthy();
    const field = screen.getByLabelText('Name') as HTMLInputElement;
    expect(field.value).toBe('Cocon – Martin');
    expect(screen.getByText("This is the name you'll see in your other calendar.")).toBeTruthy();
    fireEvent.change(field, { target: { value: '  ' } });
    next();
    expect(screen.getByText('Give your calendar a name.')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Name your calendar' })).toBeTruthy();
    await expectAccessible();
  });

  it('step 2: Me and Everyone by default; presets; nothing ticked blocks Next', async () => {
    setup();
    next();
    expect(screen.getByRole('heading', { name: 'Whose plans?' })).toBeTruthy();
    expect(screen.getByText('Plans for these people will show up, whoever added them.')).toBeTruthy();
    expect(checked(/^Me/)).toBe('true');
    expect(checked(/^Everyone/)).toBe('true');
    expect(checked(/^Alex/)).toBe('false');
    expect(checked(/^Other/)).toBe('false');
    expect(screen.getByText('Holidays, school breaks…')).toBeTruthy();
    // Kids is hidden: the app doesn't know who the children are.
    expect(screen.queryByRole('button', { name: 'Kids' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Whole family' }));
    for (const name of [/^Me/, /^Alex/, /^Mia/, /^Everyone/, /^Other/]) expect(checked(name)).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'My plans' }));
    expect(checked(/^Me/)).toBe('true');
    expect(checked(/^Everyone/)).toBe('false');

    tick(/^Me/);
    expect(screen.getByText('Pick at least one person.')).toBeTruthy();
    next();
    expect(screen.getByRole('heading', { name: 'Whose plans?' })).toBeTruthy();
    await expectAccessible();
  });

  it('step 3: the switches, the surprises warning and the collapsed sources; nothing saved before Create', async () => {
    const p = setup();
    next();
    next();
    expect(screen.getByRole('heading', { name: 'What to include' })).toBeTruthy();
    expect(screen.getByRole('switch', { name: 'My private plans' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('switch', { name: 'Surprises' }).getAttribute('aria-checked')).toBe('false');
    expect(screen.getByRole('switch', { name: 'Plan notes' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.queryByText('Anyone who can see this calendar will see these surprises.')).toBeNull();
    fireEvent.click(screen.getByRole('switch', { name: 'Surprises' }));
    expect(screen.getByText('Anyone who can see this calendar will see these surprises.')).toBeTruthy();
    expect(screen.queryByRole('switch', { name: 'Added in Cocon' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /More options/ }));
    fireEvent.click(screen.getByRole('switch', { name: 'Added by an assistant' }));
    fireEvent.click(screen.getByRole('switch', { name: 'Added in Cocon' }));
    expect(screen.getByText('Keep at least one on.')).toBeTruthy();
    expect(p.onCreate).not.toHaveBeenCalled();
    await expectAccessible();

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Create calendar' })));
    expect(p.onCreate).toHaveBeenCalledWith({
      name: 'Cocon – Martin',
      people_member_ids: [gabriel.id],
      include_everyone: true,
      include_others: false,
      include_sources: ['app'],
      include_own_private: true,
      include_secret: true,
      include_notes: true,
    });
    expect(p.tracker.track).toHaveBeenCalledWith('outgoing_calendar_created', { people_count: 1, includes_everyone: true, include_own_private: true, include_secret: true, include_notes: true });
    expect(screen.getByRole('heading', { name: 'Add it to your calendar' })).toBeTruthy();
  });

  it('step 4: Google by default off an iPhone, each tab with its steps, and Done', async () => {
    const p = setup();
    next();
    next();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Create calendar' })));
    expect(screen.getByRole('button', { name: 'Google' }).getAttribute('aria-pressed') ?? screen.getByRole('button', { name: 'Google' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByText(`https://cal.ourcocon.com/${token}.ics`)).toBeTruthy();
    expect(screen.getByText('Google and Outlook update subscribed calendars every few hours, not instantly.')).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Copy link' })));
    expect(p.copy).toHaveBeenCalledWith(`https://cal.ourcocon.com/${token}.ics`);
    expect(p.tracker.track).toHaveBeenCalledWith('outgoing_calendar_link_copied', { provider: 'google', screen: 'create' });
    expect(screen.getByRole('button', { name: 'Copied ✓' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Open Google Calendar' }));
    expect(p.openUrl).toHaveBeenCalledWith('https://calendar.google.com/calendar/r/settings/addbyurl');
    expect(screen.getByText('3. Paste the link and tap Add calendar.')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Outlook' }));
    fireEvent.click(screen.getByRole('button', { name: 'Open Outlook' }));
    expect(p.openUrl).toHaveBeenLastCalledWith('https://outlook.live.com/calendar/0/addcalendar');
    expect(screen.getByText('2. Open Outlook, then Add calendar → Subscribe from web')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Apple' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add to Apple Calendar' }));
    expect(p.openUrl).toHaveBeenLastCalledWith(`webcal://cal.ourcocon.com/${token}.ics`);
    expect(p.tracker.track).toHaveBeenCalledWith('outgoing_calendar_link_copied', { provider: 'apple', screen: 'create' });

    fireEvent.click(screen.getByRole('button', { name: 'Other' }));
    expect(screen.getByText("In your calendar app, look for 'Add calendar from URL' or 'Subscribe' and paste the link.")).toBeTruthy();
    await expectAccessible();

    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(p.onClose).toHaveBeenCalledOnce();
  });

  it('a failed save stays on step 3 and says so', async () => {
    const p = setup({ onCreate: vi.fn().mockRejectedValue(new Error('offline')) });
    next();
    next();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Create calendar' })));
    expect(screen.getByText("Couldn't save. Check your connection and try again.")).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'What to include' })).toBeTruthy();
    expect(p.tracker.track).not.toHaveBeenCalledWith('outgoing_calendar_created', expect.anything());
  });

  it('close works at every step; Back and the bar go back to a step done', () => {
    const p = setup();
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
    next();
    next();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('heading', { name: 'Whose plans?' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Go to step 1 of 4' }));
    expect(screen.getByRole('heading', { name: 'Name your calendar' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(p.onClose).toHaveBeenCalledOnce();
  });
});
