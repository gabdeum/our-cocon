// Spec 087 through the Assistant step: US1 (connect through the guided sheet, coming back moves on),
// US2 (a joiner sees what the family uses), US3 (Skip, later), the failed-connect edge case, events.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { AppState } from 'react-native';
import { ToastProvider } from '../../lib/toast';
import { alex, fakeApi, fakeTracker, family, flush, gabriel, mia } from '../../test/fakes';
import { expectAccessible } from '../../test/axe';

vi.mock('expo-clipboard', () => ({ setStringAsync: vi.fn() }));
vi.mock('expo-router', () => ({ router: { push: vi.fn(), back: vi.fn(), canGoBack: () => true, replace: vi.fn() } }));
vi.mock('../../lib/tracker', () => ({ config: { mcpUrl: 'https://mcp.ourcocon.test' } }));
const advance = vi.fn();
const flow = { session: {} as Record<string, unknown>, kind: 'create' as 'create' | 'join' };
vi.mock('./useOnboardingFlow', () => ({
  useOnboardingFlow: () => ({
    session: flow.session,
    kind: flow.kind,
    position: () => (flow.kind === 'join' ? { n: 4, of: 4 } : { n: 4, of: 6 }),
    back: vi.fn(),
    advance,
  }),
}));

const { AssistantStep, familyUse } = await import('./AssistantStep');
const { onboardingRun } = await import('./useOnboardingStep');

afterEach(() => {
  cleanup();
  advance.mockReset();
  vi.restoreAllMocks();
  onboardingRun.assistantConnected = false;
});

const martin = { ...family, name: 'The Martin Cocon' };
const claude = { claude: { clientIds: ['c1'], lastUsed: new Date() } };

function setup(kind: 'create' | 'join', api = fakeApi()) {
  advance.mockResolvedValue(true);
  const tracker = fakeTracker();
  flow.kind = kind;
  const me = kind === 'join' ? alex : gabriel;
  flow.session = { state: { status: 'ready', me, family: martin, members: [gabriel, alex, mia] }, api, tracker, refresh: vi.fn() };
  const view = render(<AssistantStep />, { wrapper: ToastProvider });
  return { api, tracker, container: view.container };
}

const card = (name: string) => screen.getByRole('radio', { name: new RegExp(`^${name},`) });

describe('AssistantStep, create (spec 087)', () => {
  it('shows the copy, the example and three cards with nothing picked (FR-001, FR-002, Q6)', async () => {
    const { api, container } = setup('create');
    await flush();
    expect(screen.getByText('Step 4 of 6 · Optional')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Bring your AI assistant' })).toBeTruthy();
    expect(screen.getByText('“Add swimming on Saturday at 10:00 and remind me to pack the bag the night before.”')).toBeTruthy();
    expect(screen.getAllByRole('radio').map((r) => r.getAttribute('aria-label'))).toEqual([
      'ChatGPT, Takes about a minute',
      'Claude, Takes about a minute',
      'Gemini, Takes about a minute',
    ]);
    expect(screen.getAllByRole('radio').every((r) => r.getAttribute('aria-checked') === 'false')).toBe(true);
    expect(screen.getByText('Only you are connected. Everything your assistant changes is marked, like “Added by Gabriel via an AI assistant”, and can be undone.')).toBeTruthy();
    expect(api.familyAssistants).not.toHaveBeenCalled();
    expect(document.body.textContent).not.toMatch(/MCP|server|token/i);
    await expectAccessible(container);
  });

  for (const [key, name] of [['chatgpt', 'ChatGPT'], ['claude', 'Claude'], ['gemini', 'Gemini']] as const) {
    it(`US1: Connect ${name} opens the guided sheet; its check finds it and the next step opens (SC-002)`, async () => {
      const myAssistants = vi.fn().mockResolvedValue({ ok: true, data: { known: { [key]: { clientIds: ['c1'], lastUsed: new Date() } }, others: [] } });
      const { tracker } = setup('create', fakeApi({ myAssistants }));
      fireEvent.click(card(name));
      fireEvent.click(screen.getByRole('button', { name: `Connect ${name}` }));
      expect(tracker.track).toHaveBeenCalledWith('onboarding_assistant_selected', { assistant: key, path: 'create', preselected: false });
      expect(tracker.track).toHaveBeenCalledWith('ai_connect_started', { assistant: key });
      // Spec 100 FR-011: Claude and ChatGPT connect from Our Cocon's page there, with no address.
      if (key === 'claude') expect(screen.getByRole('button', { name: 'Open Claude’s directory' })).toBeTruthy();
      else if (key === 'chatgpt') expect(screen.getByRole('button', { name: 'Open Our Cocon in ChatGPT' })).toBeTruthy();
      else expect(screen.getByLabelText('Our Cocon address').textContent).toBe('https://mcp.ourcocon.test/mcp');
      fireEvent.click(screen.getByRole('button', { name: "I've done this — check connection" }));
      await flush();
      expect(tracker.track).toHaveBeenCalledWith('onboarding_assistant_connected', { assistant: key, path: 'create' });
      expect(tracker.track).toHaveBeenCalledWith('onboarding_step_completed', expect.objectContaining({ step: 'assistant', skipped: false }));
      expect(advance).toHaveBeenCalledWith('assistant');
      expect(onboardingRun.assistantConnected).toBe(true);
    });
  }

  it('US1: coming back to the app checks again and moves on once it is connected (Q6)', async () => {
    let onChange: ((s: string) => void) | undefined;
    vi.spyOn(AppState, 'addEventListener').mockImplementation((_e, fn) => {
      onChange = fn as (s: string) => void;
      return { remove: vi.fn() } as never;
    });
    const myAssistants = vi.fn().mockResolvedValueOnce({ ok: true, data: { known: {}, others: [] } }).mockResolvedValue({ ok: true, data: { known: claude, others: [] } });
    const { tracker } = setup('create', fakeApi({ myAssistants }));
    fireEvent.click(card('Claude'));
    fireEvent.click(screen.getByRole('button', { name: 'Connect Claude' }));
    await flush();
    // Not there yet: nothing is said.
    onChange?.('active');
    await flush();
    expect(screen.queryByText('Not connected yet. Check step 2 and try again.')).toBeNull();
    expect(tracker.track).not.toHaveBeenCalledWith('ai_connect_failed', expect.anything());
    expect(advance).not.toHaveBeenCalled();
    onChange?.('active');
    await flush();
    expect(tracker.track).toHaveBeenCalledWith('ai_connected', { assistant: 'claude' });
    expect(advance).toHaveBeenCalledWith('assistant');
  });

  it('closing the sheet without connecting says so on the step (edge case)', async () => {
    setup('create');
    fireEvent.click(card('Gemini'));
    fireEvent.click(screen.getByRole('button', { name: 'Connect Gemini' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await flush();
    expect(screen.getByRole('alert').textContent).toBe("That didn't connect. Try again or do it later in Settings.");
    expect(advance).not.toHaveBeenCalled();
  });

  it('US3: Skip and "later" move on with nothing connected', async () => {
    const { tracker, api } = setup('create');
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    await flush();
    expect(tracker.track).toHaveBeenCalledWith('onboarding_assistant_skipped', { path: 'create', how: 'skip' });
    expect(tracker.track).toHaveBeenCalledWith('onboarding_step_completed', expect.objectContaining({ step: 'assistant', skipped: true }));
    expect(advance).toHaveBeenCalledWith('assistant');
    cleanup();
    const later = setup('create');
    fireEvent.click(screen.getByRole('button', { name: "I'll do it later in Settings" }));
    await flush();
    expect(later.tracker.track).toHaveBeenCalledWith('onboarding_assistant_skipped', { path: 'create', how: 'later' });
    expect(api.myAssistants).not.toHaveBeenCalled();
    expect(onboardingRun.assistantConnected).toBe(false);
  });
});

describe('AssistantStep, join (spec 087)', () => {
  it('US2: names who uses what and pre-selects it (FR-003, FR-005)', async () => {
    const { tracker } = setup('join', fakeApi({ familyAssistants: vi.fn().mockResolvedValue({ ok: true, data: [{ memberId: gabriel.id, assistant: 'claude' }] }) }));
    await flush();
    expect(screen.getByText('Last step · Optional')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Ask your AI assistant to help the family' })).toBeTruthy();
    expect(screen.getByText(/create recipes in The Martin Cocon, your way\.$/)).toBeTruthy();
    expect(screen.getByText(/already uses/).textContent).toBe('Gabriel already uses Claude with your Cocon.');
    expect(card('Claude').getAttribute('aria-label')).toBe('Claude, Same as Gabriel · about a minute');
    expect(card('Claude').getAttribute('aria-checked')).toBe('true');
    expect(screen.getByText('You connect with your own account. Changes are marked “Added by Alex via Claude”, so the family always knows who did what, and can be undone.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Connect Claude' }));
    expect(tracker.track).toHaveBeenCalledWith('onboarding_assistant_selected', { assistant: 'claude', path: 'join', preselected: true });
  });

  it('lists up to two members when they use different assistants (edge case)', async () => {
    const familyAssistants = vi.fn().mockResolvedValue({
      ok: true,
      data: [
        { memberId: gabriel.id, assistant: 'claude' },
        { memberId: mia.id, assistant: 'chatgpt' },
      ],
    });
    setup('join', fakeApi({ familyAssistants }));
    await flush();
    expect(screen.getByText('Gabriel uses Claude, Mia uses ChatGPT.')).toBeTruthy();
    expect(card('ChatGPT').getAttribute('aria-label')).toBe('ChatGPT, Same as Mia · about a minute');
  });

  it('nobody connected: no callout and nothing picked (edge case)', async () => {
    setup('join');
    await flush();
    expect(screen.queryByText(/already uses/)).toBeNull();
    expect(screen.getAllByRole('radio').every((r) => r.getAttribute('aria-checked') === 'false')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    await flush();
    expect(advance).toHaveBeenCalledWith('join-assistant');
  });
});

describe('familyUse', () => {
  it('keeps each member once (their latest) and pre-selects what most use, ties to the latest', () => {
    const members = [gabriel, alex, mia];
    expect(familyUse([{ memberId: gabriel.id, assistant: 'gemini' }, { memberId: mia.id, assistant: 'claude' }, { memberId: gabriel.id, assistant: 'claude' }], members)).toEqual({
      uses: [
        { name: 'Gabriel', color: 'honey', assistant: 'gemini' },
        { name: 'Mia', color: 'sky', assistant: 'claude' },
      ],
      top: 'gemini',
    });
    expect(familyUse([{ memberId: gabriel.id, assistant: 'gemini' }, { memberId: mia.id, assistant: 'claude' }, { memberId: alex.id, assistant: 'claude' }], members).top).toBe('claude');
    expect(familyUse([{ memberId: 'gone', assistant: 'claude' }], members)).toEqual({ uses: [], top: null });
  });
});
