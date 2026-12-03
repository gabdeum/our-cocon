// Spec 084: the onboarding screens. About you (FR-003, FR-004, FR-004b, FR-004c), Name your Cocon
// (US1.2, FR-005), Join (US2.1, US3) and Welcome.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { AboutYou } from './AboutYou';
import { JoinCode } from './JoinCode';
import { NameCocon } from './NameCocon';
import { Welcome } from './Welcome';
import { JoinDone } from './JoinDone';
import { DeviceSettings, type SettingsChoice } from './DeviceSettings';
import { detectDefaults, trackChanges } from '../../lib/device-defaults';
import { useOnboardingStep } from './useOnboardingStep';
import { OnboardingFrame, OnboardingNav } from './OnboardingFrame';
import { fakeApi, fakeTracker, flush } from '../../test/fakes';
import { expectAccessible } from '../../test/axe';

afterEach(cleanup);

const token = 'a'.repeat(43);

describe('Welcome', () => {
  it('offers both paths, sign-in and the language (FR-008, FR-009)', async () => {
    const pickLanguage = vi.fn();
    const props = { languageName: 'English', language: { setting: 'automatic' as const, deviceLanguage: 'en' as const, onChoose: pickLanguage }, onCreate: vi.fn(), onJoin: vi.fn(), onSignIn: vi.fn(), onDeleteAccount: vi.fn() };
    const { container } = render(<Welcome {...props} />);
    expect(screen.getByRole('heading', { name: "Everything your family shares, in one cosy place." })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Create our Cocon' }));
    fireEvent.click(screen.getByRole('button', { name: "Join my family's Cocon" }));
    // The language pill opens Menu › Language's choices in the app's menu sheet (a popover under it from 600).
    fireEvent.click(screen.getByRole('button', { name: 'Language: English. Change language' }));
    expect(screen.getByRole('radio', { name: 'Automatic (English)' }).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(screen.getByRole('radio', { name: 'Français' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(props.onCreate).toHaveBeenCalled();
    expect(props.onJoin).toHaveBeenCalled();
    expect(pickLanguage).toHaveBeenCalledWith('fr');
    expect(props.onSignIn).toHaveBeenCalled();
    await expectAccessible(container);
  });

  it('spec 092: someone without a Cocon can delete their account, after confirming', () => {
    const onDeleteAccount = vi.fn();
    render(<Welcome languageName="English" language={{ setting: 'automatic', deviceLanguage: 'en', onChoose: vi.fn() }} onCreate={vi.fn()} onJoin={vi.fn()} onSignIn={vi.fn()} onDeleteAccount={onDeleteAccount} />);
    fireEvent.click(screen.getByRole('button', { name: 'Delete my account' }));
    expect(screen.getByText('Delete your account?')).toBeTruthy();
    expect(screen.getByText("Your account is deleted and you're signed out. This can't be undone.")).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Keep it' }));
    expect(onDeleteAccount).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Delete my account' }));
    const buttons = screen.getAllByRole('button', { name: 'Delete my account' });
    fireEvent.click(buttons[buttons.length - 1] as HTMLElement);
    expect(onDeleteAccount).toHaveBeenCalledOnce();
  });
});

describe('About you', () => {
  it('create: step 1 of 6, all 8 colours free, the first picked, name required', async () => {
    const onSubmit = vi.fn().mockResolvedValue('ok');
    const { container } = render(<AboutYou kind="create" position={{ n: 1, of: 6 }} initialName="" initialColour={null} others={[]} onBack={vi.fn()} onSubmit={onSubmit} />);
    expect(screen.getByText('Step 1 of 6')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'What should your family call you?' })).toBeTruthy();
    expect(screen.getAllByRole('radio')).toHaveLength(8);
    expect(screen.getByRole('radio', { name: 'Honey' }).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await flush();
    expect(screen.getByText("Add your name so your family knows it's you.")).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Your first name'), { target: { value: 'Gabriel' } });
    fireEvent.click(screen.getByRole('radio', { name: 'Sky' }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await flush();
    expect(onSubmit).toHaveBeenCalledWith('Gabriel', 'sky', { wasPreselected: false, freeCount: 8 });
    await expectAccessible(container);
  });

  it("join: colours others have show their name and can't be picked; the first free one is picked", () => {
    render(
      <AboutYou
        kind="join"
        position={{ n: 2, of: 4 }}
        initialName="Léa"
        initialColour="honey"
        others={[
          { color: 'honey', name: 'Gabriel' },
          { color: 'peach', name: 'Marie' },
        ]}
        onSubmit={vi.fn()}
      />,
    );
    expect(screen.getByText('6 of 8 free')).toBeTruthy();
    const taken = screen.getByRole('radio', { name: 'Peach, taken by Marie' });
    expect(taken.getAttribute('aria-disabled')).toBe('true');
    expect(screen.getByRole('radio', { name: 'Rose' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByText('Colours with a letter are taken, so everyone stays easy to tell apart in the calendar.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
  });

  it('every colour is pickable once all 8 are taken (FR-004b)', () => {
    const others = (['honey', 'rose', 'sky', 'mint', 'lilac', 'peach', 'pistachio', 'clay'] as const).map((color) => ({ color, name: 'X' }));
    render(<AboutYou kind="join" position={{ n: 2, of: 4 }} initialName="Léa" initialColour="honey" others={others} onSubmit={vi.fn()} />);
    expect(screen.getByText('All colours are taken, so pick any. Your initial keeps you apart.')).toBeTruthy();
    expect(screen.getAllByRole('radio').every((r) => r.getAttribute('aria-disabled') !== 'true')).toBe(true);
  });

  it('stays on the screen when the colour was just taken (FR-004c)', async () => {
    const onSubmit = vi.fn().mockResolvedValue('color_taken');
    render(<AboutYou kind="join" position={{ n: 2, of: 4 }} initialName="Léa" initialColour="rose" others={[]} onSubmit={onSubmit} />);
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await flush();
    expect(screen.getByRole('alert').textContent).toBe('Someone just picked that colour. Choose another.');
    expect((screen.getByLabelText('Your first name') as HTMLInputElement).value).toBe('Léa');
  });
});

describe('Name your Cocon', () => {
  it('names the button and preview as you type, "Our Cocon" when empty (US1.2, FR-005)', async () => {
    const onSubmit = vi.fn().mockResolvedValue(true);
    render(<NameCocon position={{ n: 2, of: 6 }} initialFamily="" displayName="Gabriel" onBack={vi.fn()} onSubmit={onSubmit} />);
    expect(screen.getByRole('button', { name: 'Create Our Cocon' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Family name'), { target: { value: 'Martin' } });
    expect(screen.getByText('The Martin Cocon')).toBeTruthy();
    expect(screen.getByText('“Gabriel invited you to join The Martin Cocon on Our Cocon.”')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Create The Martin Cocon' }));
    await flush();
    expect(onSubmit).toHaveBeenCalledWith('The Martin Cocon', true);
  });

  it('keeps what was typed when saving fails', async () => {
    render(<NameCocon position={{ n: 2, of: 6 }} initialFamily="Martin" displayName="Gabriel" onBack={vi.fn()} onSubmit={vi.fn().mockResolvedValue(false)} />);
    fireEvent.click(screen.getByRole('button', { name: 'Create The Martin Cocon' }));
    await flush();
    expect(screen.getByRole('alert').textContent).toBe("Couldn't save. Check your connection and try again.");
    expect((screen.getByLabelText('Family name') as HTMLInputElement).value).toBe('Martin');
  });
});

describe('Join', () => {
  const found = {
    status: 'valid' as const,
    family_name: 'The Martin Cocon',
    inviter_name: 'Gabriel',
    members: [
      { name: 'Gabriel', color: 'honey' as const },
      { name: 'Marie', color: 'peach' as const },
    ],
  };

  it('shows the invite card straight away from a link (US3)', async () => {
    const api = fakeApi({ inviteStatus: vi.fn().mockResolvedValue({ ok: true, data: found }) });
    const onJoin = vi.fn().mockResolvedValue(null);
    const { container } = render(<JoinCode initialToken={token} position={{ n: 1, of: 4 }} api={api} onBack={vi.fn()} onJoin={onJoin} />);
    await flush();
    expect(screen.getByText('The Martin Cocon')).toBeTruthy();
    expect(screen.getByText('Gabriel invited you · 2 members')).toBeTruthy();
    expect(screen.getByText('Gabriel and Marie')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Join The Martin Cocon' }));
    await flush();
    expect(onJoin).toHaveBeenCalledWith(token, found);
    await expectAccessible(container);
  });

  it('finds the invite from a pasted link (US2.1)', async () => {
    const api = fakeApi({ inviteStatus: vi.fn().mockResolvedValue({ ok: true, data: found }) });
    render(<JoinCode initialToken={null} position={{ n: 1, of: 4 }} api={api} onBack={vi.fn()} onJoin={vi.fn()} />);
    expect(screen.getByText('No code? Ask whoever invited you to resend it')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Digit 1'), { target: { value: `https://app.ourcocon.com/join/${token}` } });
    await flush();
    expect(api.inviteStatus).toHaveBeenCalledWith(token);
    expect(screen.getByText('Invite found', { exact: false })).toBeTruthy();
  });

  it('says an old link has expired, with no card', async () => {
    const api = fakeApi({ inviteStatus: vi.fn().mockResolvedValue({ ok: true, data: { status: 'expired' } }) });
    render(<JoinCode initialToken={token} position={{ n: 1, of: 4 }} api={api} onBack={vi.fn()} onJoin={vi.fn()} />);
    await flush();
    expect(screen.getByRole('alert').textContent).toContain('This invite has expired. Ask for a new one.');
    expect(screen.queryByText('Invite found', { exact: false })).toBeNull();
  });

  it('finds the invite from a typed code (spec 086 US2)', async () => {
    const api = fakeApi();
    const onJoin = vi.fn().mockResolvedValue(null);
    const onLookup = vi.fn();
    render(<JoinCode initialToken={null} position={{ n: 1, of: 4 }} api={api} onBack={vi.fn()} onLookup={onLookup} onJoin={onJoin} />);
    fireEvent.change(screen.getByLabelText('Digit 1'), { target: { value: '482 917' } });
    await flush();
    expect(api.lookupInvite).toHaveBeenCalledWith('482917');
    expect(onLookup).toHaveBeenCalledWith('found', 'code');
    expect(screen.getByText('The Martin Cocon')).toBeTruthy();
    expect(screen.getByText('Gabriel invited you · 2 members')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Join The Martin Cocon' }));
    await flush();
    expect(onJoin).toHaveBeenCalledWith('b'.repeat(43), expect.objectContaining({ status: 'valid', family_name: 'The Martin Cocon' }));
  });

  it.each([
    ['expired', { status: 'expired', inviter_name: 'Gabriel Martin' }, 'This invite has expired. Ask Gabriel for a new one.'],
    ['not_found', { status: 'not_found' }, "We can't find that code. Check the numbers or ask for the link."],
    ['rate_limited', { status: 'rate_limited' }, 'Too many tries. Wait a few minutes and try again.'],
  ])('says why a code finds nothing: %s (spec 086 US3, edge cases)', async (result, data, message) => {
    const api = fakeApi({ lookupInvite: vi.fn().mockResolvedValue({ ok: true, data }) });
    const onLookup = vi.fn();
    render(<JoinCode initialToken={null} position={{ n: 1, of: 4 }} api={api} onBack={vi.fn()} onLookup={onLookup} onJoin={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Digit 1'), { target: { value: '123456' } });
    await flush();
    expect(screen.getByRole('alert').textContent).toContain(message);
    expect(screen.queryByText('Invite found', { exact: false })).toBeNull();
    expect(onLookup).toHaveBeenCalledWith(result, 'code');
  });

  it('counts a malformed link as an expired lookup', async () => {
    const onLookup = vi.fn();
    render(<JoinCode initialToken="nope" position={{ n: 1, of: 4 }} api={fakeApi()} onBack={vi.fn()} onLookup={onLookup} onJoin={vi.fn()} />);
    await flush();
    expect(onLookup).toHaveBeenCalledWith('expired', 'link');
    expect(screen.getByRole('alert').textContent).toContain('This invite has expired. Ask for a new one.');
  });

  it('reports a link\'s answer as a lookup via link', async () => {
    const onLookup = vi.fn();
    render(<JoinCode initialToken={token} position={{ n: 1, of: 4 }} api={fakeApi()} onBack={vi.fn()} onLookup={onLookup} onJoin={vi.fn()} />);
    await flush();
    expect(onLookup).toHaveBeenCalledWith('found', 'link');
  });

  it('reads "Join as James?" for a managed member\'s invite', async () => {
    const api = fakeApi({ inviteStatus: vi.fn().mockResolvedValue({ ok: true, data: { ...found, member_name: 'James' } }) });
    render(<JoinCode initialToken={token} position={{ n: 1, of: 4 }} api={api} onBack={vi.fn()} onJoin={vi.fn()} />);
    await flush();
    expect(screen.getByText('Join as James?')).toBeTruthy();
  });
});

describe("You're in", () => {
  it('welcomes the new member with what the family shares (US2)', async () => {
    const onOpen = vi.fn();
    const { container } = render(
      <JoinDone
        familyName="The Martin Cocon"
        name="Léa"
        members={[
          { initial: 'G', color: 'honey' },
          { initial: 'M', color: 'peach' },
          { initial: 'L', color: 'rose' },
        ]}
        others={['Gabriel', 'Marie']}
        stats={{ recipes: 24, toBuy: 8, thisWeek: 3 }}
        busy={false}
        onOpen={onOpen}
      />,
    );
    expect(screen.getByRole('heading', { name: 'Welcome to The Martin Cocon, Léa' })).toBeTruthy();
    expect(screen.getByText("Gabriel and Marie know you're here. This is what your family already shares:")).toBeTruthy();
    expect(screen.getByText('24')).toBeTruthy();
    expect(screen.getByText('To buy')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Open our Cocon' }));
    expect(onOpen).toHaveBeenCalled();
    await expectAccessible(container);
  });
});

describe('step events (Tracking)', () => {
  it('sends the step viewed, then completed with whether it was skipped', () => {
    const tracker = fakeTracker();
    const { result } = renderHook(() => useOnboardingStep(tracker, 'create', 'assistant'));
    expect(tracker.track).toHaveBeenCalledWith('onboarding_step_viewed', { path: 'create', step: 'assistant' });
    result.current(true);
    expect(tracker.track).toHaveBeenCalledWith('onboarding_step_completed', expect.objectContaining({ path: 'create', step: 'assistant', skipped: true }));
  });
});

describe('Settings, pre-filled from the device (spec 085)', () => {
  const france: SettingsChoice = { timeFormat: '24h', units: 'metric', weekStart: 'monday', storeProfile: 'eu' };
  const chooseLanguage = vi.fn();
  const language = { setting: 'automatic' as const, deviceLanguage: 'en' as const, onChoose: chooseLanguage };
  const base = { position: { n: 3, of: 6 }, initial: france, fromPhone: true, languageName: 'English', language, onChange: vi.fn(), onBack: vi.fn() };

  it("US1: it's already right: the phone's values, marked, saved as they are", async () => {
    const onSubmit = vi.fn().mockResolvedValue(true);
    const { container } = render(<DeviceSettings kind="create" {...base} onSubmit={onSubmit} />);
    expect(screen.getByRole('heading', { name: 'We set things up for you' })).toBeTruthy();
    expect(screen.getByText('✓ From your phone')).toBeTruthy();
    expect(screen.getByText('Tap anything to change it.')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Language/ }).textContent).toContain('English');
    // Language opens a sheet (a centred card from 600), like the other choices.
    fireEvent.click(screen.getByRole('link', { name: /Language/ }));
    expect(screen.getByRole('radio', { name: 'Automatic (English)' }).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(screen.getByRole('radio', { name: 'Français' }));
    expect(chooseLanguage).toHaveBeenCalledWith('fr');
    expect(screen.getByText('Dinner at 19:30')).toBeTruthy();
    expect(screen.getByText('250 g · 200 ml · 180 °C')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Where you shop/ }).textContent).toContain('Europe');
    expect(screen.getByRole('link', { name: /Week starts on/ }).textContent).toContain('Monday');
    expect(screen.queryByRole('button', { name: 'Skip' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Looks good' }));
    await flush();
    expect(onSubmit).toHaveBeenCalledWith(france);
    await expectAccessible(container);
  });

  it('US2: 12-hour reads "Dinner at 7:30 pm" and is what gets saved', async () => {
    const onSubmit = vi.fn().mockResolvedValue(true);
    render(<DeviceSettings kind="create" {...base} onSubmit={onSubmit} />);
    fireEvent.click(screen.getByRole('button', { name: '12-hour' }));
    expect(screen.getByText('Dinner at 7:30 pm')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Imperial' }));
    expect(screen.getByText('1 cup · 7 oz · 350 °F')).toBeTruthy();
    // FR-007: where you shop doesn't follow Units after detection.
    expect(screen.getByRole('link', { name: /Where you shop/ }).textContent).toContain('Europe');
    fireEvent.click(screen.getByRole('link', { name: /Week starts on/ }));
    fireEvent.click(screen.getByRole('radio', { name: 'Sunday' }));
    fireEvent.click(screen.getByRole('button', { name: 'Looks good' }));
    await flush();
    expect(onSubmit).toHaveBeenCalledWith({ timeFormat: '12h', units: 'imperial', weekStart: 'sunday', storeProfile: 'eu' });
  });

  it("US3: a joiner's own settings are editable, the family's are read-only with who chose them", () => {
    const { container } = render(
      <DeviceSettings kind="join" {...base} shared={{ familyName: 'The Martin Cocon', storeProfile: 'eu', ownerName: 'Gabriel' }} onSubmit={vi.fn()} />,
    );
    expect(screen.getByRole('heading', { name: 'Make it feel like yours' })).toBeTruthy();
    expect(screen.getByText('Shared by The Martin Cocon')).toBeTruthy();
    expect(screen.queryByRole('link', { name: /Where you shop/ })).toBeNull();
    expect(screen.getByText("Gabriel chose these for the whole family, so everyone's grocery list matches. Change them together in Settings.")).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Metric' })).toBeTruthy();
    expect(screen.getByRole('link', { name: /Week starts on/ })).toBeTruthy();
    return expectAccessible(container);
  });

  it('no "From your phone" when nothing could be read, and a failed save keeps the screen', async () => {
    render(<DeviceSettings kind="create" {...base} fromPhone={false} onSubmit={vi.fn().mockResolvedValue(false)} />);
    expect(screen.queryByText('✓ From your phone')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Looks good' }));
    await flush();
    expect(screen.getByRole('alert').textContent).toBe("Couldn't save. Check your connection and try again.");
  });

  it('counts each value changed from what the device said, once (Tracking)', () => {
    const tracker = fakeTracker();
    const found = detectDefaults({ locale: 'en-FR', hourCycle: 'h23', firstDay: 1, timeZone: 'Europe/Paris' });
    trackChanges(tracker, found, { ...france, timeFormat: '12h' }, 'fr');
    expect(tracker.track).toHaveBeenCalledWith('onboarding_default_changed', { field: 'time_format', from: '24h', to: '12h' });
    expect(tracker.track).toHaveBeenCalledWith('onboarding_default_changed', { field: 'language', from: 'en', to: 'fr' });
    expect(tracker.track).toHaveBeenCalledTimes(2);
  });
});

describe('the step bar', () => {
  it('opens a step already reached; the current one and those ahead are not buttons', () => {
    const go = vi.fn();
    render(
      <OnboardingNav.Provider value={{ first: 1, go }}>
        <OnboardingFrame position={{ n: 3, of: 4 }} title="Make it feel like yours" main={{ label: 'Looks good', onPress: vi.fn() }} />
      </OnboardingNav.Provider>,
    );
    expect(screen.queryByRole('button', { name: 'Go to step 1 of 4' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Go to step 3 of 4' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Go to step 4 of 4' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Go to step 2 of 4' }));
    expect(go).toHaveBeenCalledWith(1);
  });
});
