// Spec 025: Settings › AI assistants (OC-Connect). US1: Connect shows the steps, the address with
// Copy and a check, then the row reads "Connected · used just now". US2: Manage shows the last use
// and permissions, and Disconnect asks first. FR-003: "What AI can do" changes a permission (L67).
// Edge: an assistant that can't connect yet reads "Not available yet".
import { Linking } from 'react-native';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { render } from '../../test/render';
import type { AssistantConnections } from '@cocon/data';
import { DEFAULT_AI_PERMISSIONS } from '@cocon/schemas';
import { fakeTracker, flush, last } from '../../test/fakes';
import { ASSISTANTS } from '../../lib/assistants';
import { expectAccessible } from '../../test/axe';

vi.mock('expo-image-picker', () => ({}));
vi.mock('expo-image-manipulator', () => ({ ImageManipulator: {}, SaveFormat: { JPEG: 'jpeg' } }));
vi.mock('expo-crypto', () => ({ randomUUID: () => 'unused' }));

const { AiConnections } = await import('./AiConnections');
type Props = Parameters<typeof AiConnections>[0];

afterEach(cleanup);

const now = new Date('2026-10-26T12:00:00Z');
const hoursAgo = (h: number) => new Date(now.getTime() - h * 60 * 60 * 1000);
const connections: AssistantConnections = {
  known: { claude: { clientIds: ['c1', 'c2'], lastUsed: hoursAgo(2) }, chatgpt: { clientIds: ['c3'], lastUsed: hoursAgo(1) } },
  others: [],
};
const address = 'https://mcp.ourcocon.com/mcp';

function setup(over: Partial<Props> = {}) {
  const tracker = fakeTracker();
  const props = {
    onCheck: vi.fn(async () => connections),
    onDisconnect: vi.fn(async () => undefined),
    onSetPermission: vi.fn(async () => undefined),
    onCopy: vi.fn(async () => undefined),
  };
  render(
    <AiConnections
      assistants={connections}
      permissions={{ ...DEFAULT_AI_PERMISSIONS, recipes_delete: false }}
      address={address}
      tracker={tracker}
      onRetry={vi.fn()}
      onBack={vi.fn()}
      now={now}
      {...props}
      {...over}
    />,
  );
  return { tracker, ...props, ...over };
}

describe('AI assistants', () => {
  it('lists Claude, ChatGPT and Gemini with their status, then permissions and phrases to try', async () => {
    setup();
    expect(screen.getByRole('heading', { name: 'AI assistants, just for you' })).toBeTruthy();
    expect(screen.getByText('Let your AI save recipes, fill the grocery list and add plans for you. Each person connects their own.')).toBeTruthy();
    expect(screen.getByText('Connected · used 2 h ago')).toBeTruthy();
    expect(screen.getByText('Connected · used 1 h ago')).toBeTruthy();
    expect(screen.getByText('Not connected')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Manage Claude' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Connect Gemini' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'What AI can do' })).toBeTruthy();
    expect(screen.getByRole('switch', { name: 'Create & edit recipes' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('switch', { name: 'Delete recipes' }).getAttribute('aria-checked')).toBe('false');
    // Spec 044: "Add & change events" sits between the grocery list and deleting recipes; spec 060's
    // "Add & change reminders" right after it, then spec 111's "Lists: read and change".
    expect(screen.getAllByRole('switch').map((s) => s.getAttribute('aria-label'))).toEqual([
      'Create & edit recipes',
      'Change the grocery list',
      'Add & change plans',
      'Add & change to-dos',
      'Lists: read and change',
      'Delete recipes',
    ]);
    expect(screen.getByText('Try saying')).toBeTruthy();
    expect(screen.getByText('“Save my mum\'s ratatouille to Our Cocon. It serves 4.”')).toBeTruthy();
    expect(screen.getByText('“Add what I need for the quiche to our groceries.”')).toBeTruthy();
    expect(screen.getByText('“Add James’s pediatrician on Wednesday morning.”')).toBeTruthy();
    // Spec 030 SC-001.
    await expectAccessible();
  });

  it('US1: Connect guides through the steps, copies the address, and checks the connection', async () => {
    const onCheck = vi.fn(async () => ({ ...connections, known: { ...connections.known, gemini: { clientIds: ['c9'], lastUsed: now } } }));
    const { tracker, onCopy } = setup({ assistants: { known: {}, others: [] }, onCheck });
    fireEvent.click(screen.getByRole('button', { name: 'Connect Gemini' }));
    expect(tracker.track).toHaveBeenCalledWith('ai_connect_started', { assistant: 'gemini' });
    expect(screen.getByText('Connect Gemini')).toBeTruthy();
    expect(screen.getAllByRole('listitem').some((li) => li.textContent?.includes('open Settings › Connected Apps. Under Custom apps, choose Add a custom app'))).toBe(true);
    expect(screen.getByText('For now, Gemini only offers this in the US, with a personal Google account.')).toBeTruthy();
    expect(screen.getByLabelText('Our Cocon address').textContent).toBe(address);

    fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
    await flush();
    expect(onCopy).toHaveBeenCalledWith(address);
    expect(screen.getByRole('button', { name: 'Copied ✓' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: "I've done this — check connection" }));
    await flush();
    expect(screen.getByText('Connected!')).toBeTruthy();
    expect(tracker.track).toHaveBeenCalledWith('ai_connected', { assistant: 'gemini' });
  });

  it('US1: once connected, the row reads "Connected · used just now"', () => {
    setup({ assistants: { known: { claude: { clientIds: ['c1'], lastUsed: now } }, others: [] } });
    expect(screen.getByText('Connected · used just now')).toBeTruthy();
  });

  it('spec 100 SC-005: Claude connects from its directory, with no address to copy', async () => {
    const openURL = vi.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const onCheck = vi.fn(async () => ({ known: { claude: { clientIds: ['c9'], lastUsed: now } }, others: [] }));
    const { tracker } = setup({ assistants: { known: {}, others: [] }, onCheck });
    fireEvent.click(screen.getByRole('button', { name: 'Connect Claude' }));
    expect(screen.getAllByRole('listitem').slice(-3).map((li) => li.textContent)).toEqual([
      '1.Open Our Cocon in Claude’s directory.Open Claude’s directory',
      '2.Sign in to Claude if asked, then tap Connect.',
      '3.When Claude asks, sign in to Our Cocon and tap Allow.',
    ]);
    expect(screen.queryByLabelText('Our Cocon address')).toBeNull();
    expect(screen.getByText('It opens claude.ai in your browser. Once added there, Our Cocon works in the Claude app too.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Open Claude’s directory' }));
    expect(openURL).toHaveBeenCalledWith('https://claude.ai/directory/our-cocon');
    fireEvent.click(screen.getByRole('button', { name: "I've done this — check connection" }));
    await flush();
    expect(screen.getByText('Connected!')).toBeTruthy();
    expect(tracker.track).toHaveBeenCalledWith('ai_connected', { assistant: 'claude' });
    openURL.mockRestore();
  });

  it('says which step to check when the assistant isn’t connected yet', async () => {
    const { tracker } = setup({ assistants: { known: {}, others: [] }, onCheck: vi.fn(async () => ({ known: {}, others: [] })) });
    fireEvent.click(screen.getByRole('button', { name: 'Connect Claude' }));
    expect(screen.getByText(/Sign in to Claude if asked/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: "I've done this — check connection" }));
    await flush();
    expect(screen.getByText('Not connected yet. Check step 2 and try again.')).toBeTruthy();
    expect(tracker.track).toHaveBeenCalledWith('ai_connect_failed', { assistant: 'claude', step: 2 });
  });

  it('US2: Manage shows the last use and permissions; Disconnect asks, then revokes every grant', async () => {
    const { tracker, onDisconnect } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Manage Claude' }));
    expect(screen.getByText('Last used 2 h ago')).toBeTruthy();
    expect(screen.getAllByText('Change the grocery list')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
    expect(screen.getByRole('alertdialog', { name: 'Disconnect Claude?' }).textContent).toContain("It won't be able to see or change your recipes, groceries and calendar.");
    expect(onDisconnect).not.toHaveBeenCalled();
    fireEvent.click(last(screen.getAllByRole('button', { name: 'Disconnect' })));
    await flush();
    expect(onDisconnect).toHaveBeenCalledWith(['c1', 'c2']);
    expect(tracker.track).toHaveBeenCalledWith('ai_disconnected', { assistant: 'claude' });
  });

  it('says what to do when Disconnect fails', async () => {
    const { tracker } = setup({ onDisconnect: vi.fn(async () => Promise.reject(new Error('offline'))) });
    fireEvent.click(screen.getByRole('button', { name: 'Manage ChatGPT' }));
    fireEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
    fireEvent.click(last(screen.getAllByRole('button', { name: 'Disconnect' })));
    await flush();
    expect(screen.getByText("Couldn't disconnect. Check your connection and try again.")).toBeTruthy();
    expect(tracker.track).not.toHaveBeenCalledWith('ai_disconnected', expect.anything());
  });

  it('an app it can’t name is listed under its own name, so it can be disconnected too', async () => {
    const { tracker, onDisconnect } = setup({ assistants: { known: {}, others: [{ name: 'Claude Code', clientIds: ['c7'], lastUsed: hoursAgo(3) }] } });
    fireEvent.click(screen.getByRole('button', { name: 'Manage “Claude Code”' }));
    fireEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
    fireEvent.click(last(screen.getAllByRole('button', { name: 'Disconnect' })));
    await flush();
    expect(onDisconnect).toHaveBeenCalledWith(['c7']);
    expect(tracker.track).toHaveBeenCalledWith('ai_disconnected', { assistant: 'other' });
  });

  it('FR-003: a permission changes in one tap, from its switch', async () => {
    const { tracker, onSetPermission } = setup();
    expect(screen.getByText('For the AI assistants you connect. Everyone in your family chooses for their own.')).toBeTruthy();
    fireEvent.click(screen.getByRole('switch', { name: 'Delete recipes' }));
    expect(screen.getByRole('switch', { name: 'Delete recipes' }).getAttribute('aria-checked')).toBe('true');
    await flush();
    expect(onSetPermission).toHaveBeenCalledWith('recipes_delete', true);
    expect(tracker.track).toHaveBeenCalledWith('ai_permission_changed', { permission: 'recipes_delete', allowed: true });
  });

  it('spec 044 FR-003: "Add & change events" turns off like the others', async () => {
    const { tracker, onSetPermission } = setup();
    fireEvent.click(screen.getByRole('switch', { name: 'Add & change plans' }));
    await flush();
    expect(onSetPermission).toHaveBeenCalledWith('events', false);
    expect(tracker.track).toHaveBeenCalledWith('ai_permission_changed', { permission: 'events', allowed: false });
  });

  it('spec 060 FR-002: "Add & change reminders" turns off like the others', async () => {
    const { tracker, onSetPermission } = setup();
    fireEvent.click(screen.getByRole('switch', { name: 'Add & change to-dos' }));
    await flush();
    expect(onSetPermission).toHaveBeenCalledWith('reminders', false);
    expect(tracker.track).toHaveBeenCalledWith('ai_permission_changed', { permission: 'reminders', allowed: false });
  });

  it('a switch that couldn’t save goes back and says so', async () => {
    const { tracker } = setup({ onSetPermission: vi.fn(async () => Promise.reject(new Error('offline'))) });
    fireEvent.click(screen.getByRole('switch', { name: 'Change the grocery list' }));
    await flush();
    expect(screen.getByRole('switch', { name: 'Change the grocery list' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByText("Couldn't save. Check your connection and try again.")).toBeTruthy();
    expect(tracker.track).not.toHaveBeenCalled();
  });

  it('ChatGPT connects from its plugin page, with no address to copy, and says to retry a safety check', () => {
    const openURL = vi.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    setup({ assistants: { known: {}, others: [] } });
    fireEvent.click(screen.getByRole('button', { name: 'Connect ChatGPT' }));
    expect(screen.getAllByRole('listitem').slice(-3).map((li) => li.textContent)).toEqual([
      '1.Open Our Cocon’s page in ChatGPT.Open Our Cocon in ChatGPT',
      '2.Sign in to ChatGPT if asked, then tap Connect.',
      '3.When ChatGPT asks, sign in to Our Cocon and tap Allow.',
    ]);
    expect(screen.queryByLabelText('Our Cocon address')).toBeNull();
    expect(screen.getByText('Once connected, Our Cocon works everywhere you use ChatGPT with the same account.')).toBeTruthy();
    expect(screen.getByText('ChatGPT sometimes stops a request for a safety check. If that happens, just ask again.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Open Our Cocon in ChatGPT' }));
    expect(openURL).toHaveBeenCalledWith('https://chatgpt.com/plugins/plugin_asdk_app_6b1d8e5118848191b4921f1c49ddd07f?open_in_app');
    openURL.mockRestore();
  });

  it('steps highlight what to tap', () => {
    setup({ assistants: { known: {}, others: [] } });
    fireEvent.click(screen.getByRole('button', { name: 'Connect Gemini' }));
    // Each one its own highlighted piece, as amounts are in recipe steps (StepText).
    for (const label of ['Settings › Connected Apps', 'Custom apps', 'Add a custom app', 'Next']) expect(screen.getByText(label)).toBeTruthy();
    expect(screen.queryByText(/\*\*/)).toBeNull();
  });

  it('an assistant that can’t connect yet reads "Not available yet", with why', () => {
    setup({ assistants: { known: {}, others: [] }, list: ASSISTANTS.map((a) => (a.key === 'gemini' ? { ...a, available: false } : a)) });
    expect(screen.getByText('Not available yet')).toBeTruthy();
    expect(screen.getByText("Gemini can't connect to apps like Our Cocon yet. We'll add it here as soon as it can.")).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Connect Gemini' })).toBeNull();
  });

  it('offline, nothing can change', () => {
    setup({ readOnly: true, assistants: { known: {}, others: [] } });
    expect(screen.getByRole('button', { name: 'Connect Claude' }).getAttribute('aria-disabled')).toBe('true');
    expect(screen.getByRole('switch', { name: 'Delete recipes' }).getAttribute('aria-disabled')).toBe('true');
  });

  it('a failed Disconnect isn’t shown again on the next Manage', async () => {
    setup({ onDisconnect: vi.fn(async () => Promise.reject(new Error('offline'))) });
    fireEvent.click(screen.getByRole('button', { name: 'Manage Claude' }));
    fireEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
    fireEvent.click(last(screen.getAllByRole('button', { name: 'Disconnect' })));
    await flush();
    // Spec 053 FR-015: the failure is a toast; closed, it doesn't come back with the next Manage.
    expect(screen.getByRole('status').textContent).toBe("Couldn't disconnect. Check your connection and try again.");
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    fireEvent.click(screen.getByRole('button', { name: 'Manage ChatGPT' }));
    expect(screen.queryByText("Couldn't disconnect. Check your connection and try again.")).toBeNull();
  });
});
