// Spec 089: onboarding on larger screens. The step panel and two-panel layout from 960 (US1, FR-004),
// the phone layout in a centred column at 600–959 (US2, FR-003), and resizing across tiers keeping
// what was typed and picked (US3, SC-002).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { AboutYou } from './AboutYou';
import { DeviceSettings, type SettingsChoice } from './DeviceSettings';
import { JoinCode } from './JoinCode';
import { JoinDone } from './JoinDone';
import { OnboardingFrame, OnboardingNav, OnboardingPanel } from './OnboardingFrame';
import { Welcome } from './Welcome';
import { expectAccessible } from '../../test/axe';

const dims = vi.hoisted(() => ({ width: 1280, height: 800 }));
vi.mock('react-native', async (actual) => ({ ...(await actual<typeof import('react-native')>()), useWindowDimensions: () => ({ ...dims, scale: 2, fontScale: 1 }) }));

beforeEach(() => {
  dims.width = 1280;
});
afterEach(cleanup);

const france: SettingsChoice = { timeFormat: '24h', units: 'metric', weekStart: 'monday', storeProfile: 'eu' };
const language = { setting: 'automatic' as const, deviceLanguage: 'en' as const, onChoose: vi.fn() };
const settings = { position: { n: 3, of: 6 }, initial: france, fromPhone: true, languageName: 'English', language, onChange: vi.fn(), onBack: vi.fn(), onSubmit: vi.fn() };
const aboutYou = { kind: 'create' as const, position: { n: 1, of: 6 }, initialName: '', initialColour: null, others: [], onBack: vi.fn(), onSubmit: vi.fn() };

describe('expanded, from 960 (US1)', () => {
  it('shows the step panel beside the step: done, current and upcoming steps, and both settings groups', async () => {
    const go = vi.fn();
    const { container } = render(
      <OnboardingNav.Provider value={{ first: 0, go }}>
        <DeviceSettings kind="create" {...settings} />
      </OnboardingNav.Provider>,
    );
    const panel = screen.getByTestId('onboarding-step-panel');
    expect(within(panel).getByText('Set up your Cocon')).toBeTruthy();
    expect(within(panel).getByText('Six short steps. You can change everything later in Settings.')).toBeTruthy();
    const steps = within(panel).getAllByRole('listitem');
    expect(steps.map((s) => s.textContent)).toEqual(['About you', 'Name your Cocon', '3Settings', '4AI assistant', '5Free trial', '6Invite your family']);
    expect(steps[2]?.getAttribute('aria-current')).toBe('step');
    expect(steps[3]?.getAttribute('aria-current')).toBeNull();
    // It replaces the progress bar; the overline stays.
    expect(screen.queryByRole('group', { name: 'Step 3 of 6' })).toBeNull();
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(screen.getByText('Step 3 of 6')).toBeTruthy();
    // A step already reached opens again; the current one and those ahead aren't buttons.
    fireEvent.click(within(panel).getByRole('button', { name: 'Name your Cocon, done. Go to step 2 of 6' }));
    expect(go).toHaveBeenCalledWith(1);
    expect(within(panel).queryByRole('button', { name: /Settings/ })).toBeNull();
    // Back sits in the button row under the content, as on the phone.
    expect(screen.getByRole('button', { name: 'Back' })).toBeTruthy();
    // The step's column is the same width on every step (Gabriel, 2026-12-01).
    expect(screen.getByTestId('onboarding-column').style.maxWidth).toBe('760px');
    expect(screen.getByText('Just for you')).toBeTruthy();
    expect(screen.getByText('For the whole family')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Looks good' })).toBeTruthy();
    await expectAccessible(container);
  });

  it('names the family being joined and opens the language menu from the panel', () => {
    render(
      <OnboardingPanel.Provider value={{ join: true, familyName: 'The Martin Cocon', languageName: 'English', language }}>
        <DeviceSettings kind="join" {...settings} position={{ n: 3, of: 4 }} shared={{ familyName: 'The Martin Cocon', storeProfile: 'eu', ownerName: 'Gabriel' }} />
      </OnboardingPanel.Provider>,
    );
    const panel = screen.getByTestId('onboarding-step-panel');
    expect(within(panel).getByText('Join The Martin Cocon')).toBeTruthy();
    expect(within(panel).getByText("Four quick steps and you're in.")).toBeTruthy();
    expect(within(panel).getAllByRole('listitem').map((s) => s.textContent)).toEqual(['Join with a code', 'About you', '3Your settings', '4AI assistant']);
    // The menu opens as a popover beside the button (placed once the button is measured, not in jsdom).
    const button = within(panel).getByRole('button', { name: 'Language: English. Change language' });
    fireEvent.click(button);
    expect(button.getAttribute('aria-expanded')).toBe('true');
  });

  it('keeps the same column on a form step, and puts Skip beside the overline', () => {
    render(<AboutYou {...aboutYou} />);
    expect(screen.getByTestId('onboarding-column').style.maxWidth).toBe('760px');
    cleanup();
    render(<OnboardingFrame position={{ n: 4, of: 6 }} overline="Step 4 of 6 · Optional" onSkip={vi.fn()} title="Bring your AI assistant" main={{ label: 'Connect', onPress: vi.fn() }} />);
    const overline = screen.getByText('Step 4 of 6 · Optional');
    expect(overline.parentElement?.textContent).toBe('Step 4 of 6 · OptionalSkip');
  });

  it('reads "Join a Cocon" on the code step, before the family is known', () => {
    const api = { inviteStatus: vi.fn(), lookupInvite: vi.fn() };
    render(<JoinCode initialToken={null} position={{ n: 1, of: 4 }} api={api as never} onBack={vi.fn()} onJoin={vi.fn()} onLookup={vi.fn()} />);
    expect(within(screen.getByTestId('onboarding-step-panel')).getByText('Join a Cocon')).toBeTruthy();
    // From 600 the overline is drawn on the code step.
    expect(screen.getByText('Step 1 of 4')).toBeTruthy();
  });

  it('Welcome and You\'re in have no step panel', () => {
    render(<Welcome languageName="English" language={language} onCreate={vi.fn()} onJoin={vi.fn()} onSignIn={vi.fn()} />);
    expect(screen.queryByTestId('onboarding-step-panel')).toBeNull();
    expect(screen.getByRole('button', { name: 'Create our Cocon' })).toBeTruthy();
    cleanup();
    render(<JoinDone familyName="The Martin Cocon" name="Léa" members={[{ initial: 'G', color: 'honey' }]} others={['Gabriel']} stats={null} busy={false} onOpen={vi.fn()} />);
    expect(screen.queryByTestId('onboarding-step-panel')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Welcome to The Martin Cocon, Léa' })).toBeTruthy();
  });
});

describe('medium, 600–959 (US2)', () => {
  it('shows the phone layout in a centred column up to 560', () => {
    dims.width = 768;
    render(<DeviceSettings kind="create" {...settings} />);
    expect(screen.queryByTestId('onboarding-step-panel')).toBeNull();
    expect(screen.getByRole('progressbar', { name: 'Step 3 of 6' })).toBeTruthy();
    expect(screen.getByTestId('onboarding-column').style.maxWidth).toBe('560px');
  });
});

describe('resizing mid-step (US3, SC-002)', () => {
  it('keeps the name and colour on About you across every tier', () => {
    const { rerender } = render(<AboutYou {...aboutYou} />);
    fireEvent.change(screen.getByLabelText('Your first name'), { target: { value: 'Léa' } });
    fireEvent.click(screen.getByRole('radio', { name: 'Rose' }));
    for (const width of [800, 390, 1280]) {
      dims.width = width;
      rerender(<AboutYou {...aboutYou} />);
      expect((screen.getByLabelText('Your first name') as HTMLInputElement).value).toBe('Léa');
      expect(screen.getByRole('radio', { name: 'Rose' }).getAttribute('aria-checked')).toBe('true');
    }
  });

  it('keeps the picked settings', () => {
    const { rerender } = render(<DeviceSettings kind="create" {...settings} />);
    fireEvent.click(screen.getByRole('button', { name: '12-hour' }));
    dims.width = 700;
    rerender(<DeviceSettings kind="create" {...settings} />);
    expect(screen.getByText('Dinner at 7:30 pm')).toBeTruthy();
    expect(screen.getByRole('progressbar')).toBeTruthy();
  });
});
