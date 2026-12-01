// Spec 086 US1, FR-003, FR-004, FR-007 and Tracking through the Invite step: the family's invite
// (QR code, code, 24 hours), Send invite, Copy link, and "Done for now" counting what was sent.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ToastProvider } from '../../lib/toast';
import { fakeApi, fakeTracker, family, flush, gabriel } from '../../test/fakes';
import { expectAccessible } from '../../test/axe';

vi.mock('expo-linking', () => ({ createURL: (p: string) => p }));
vi.mock('expo-clipboard', () => ({ setStringAsync: vi.fn() }));
vi.mock('expo-router', () => ({ router: { push: vi.fn(), back: vi.fn(), canGoBack: () => true, replace: vi.fn() } }));
const finish = vi.fn();
const flow = { session: {} as Record<string, unknown> };
vi.mock('./useOnboardingFlow', () => ({
  useOnboardingFlow: () => ({ session: flow.session, kind: 'create', position: () => ({ n: 6, of: 6 }), back: vi.fn(), finish }),
}));

const { InviteStep } = await import('./InviteStep');

afterEach(() => {
  cleanup();
  finish.mockReset();
});

const token = 'a'.repeat(43);
const martin = { ...family, name: 'The Martin Cocon' };

function setup(api = fakeApi()) {
  const tracker = fakeTracker();
  const shareDeps = { share: vi.fn().mockResolvedValue(undefined), copy: vi.fn() };
  flow.session = { state: { status: 'ready', me: gabriel, family: martin, members: [gabriel] }, api, tracker, refresh: vi.fn() };
  const view = render(<InviteStep shareDeps={shareDeps} />, { wrapper: ToastProvider });
  return { api, tracker, shareDeps, container: view.container };
}

describe('InviteStep (spec 086)', () => {
  it('shows the family invite: QR code, the code to say, 24 hours, the callout (FR-003, FR-004)', async () => {
    const { tracker, container } = setup();
    await flush();
    expect(screen.getByText('The Martin Cocon is ready. Send this to anyone who lives with you or cooks with you.')).toBeTruthy();
    expect(screen.getByRole('img', { name: 'QR code to scan in person' })).toBeTruthy();
    expect(screen.getByText('482 917')).toBeTruthy();
    expect(screen.getByLabelText('Code 4 8 2 9 1 7')).toBeTruthy();
    expect(screen.getByText(`Works for 24 hours · ${window.location.host}/join`)).toBeTruthy();
    expect(screen.getByText('Everyone joins as a full member. You can change roles later in Settings.')).toBeTruthy();
    expect(tracker.track).toHaveBeenCalledWith('invite_created', { source: 'onboarding', auto_renewed: false });
    await expectAccessible(container);
  });

  it('Send invite opens the share sheet with the link (US1)', async () => {
    const { tracker, shareDeps } = setup();
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Send invite' }));
    await flush();
    expect(shareDeps.share).toHaveBeenCalledWith({ message: `Join The Martin Cocon on Our Cocon: ${window.location.origin}/join/${token}` });
    expect(tracker.track).toHaveBeenCalledWith('invite_shared', { method: 'share_sheet', source: 'onboarding' });
  });

  it('Copy link copies it and says so (FR-007)', async () => {
    const { tracker, shareDeps } = setup();
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Copy link' }));
    await flush();
    expect(shareDeps.copy).toHaveBeenCalledWith(`${window.location.origin}/join/${token}`);
    expect(screen.getByText('Link copied')).toBeTruthy();
    expect(tracker.track).toHaveBeenCalledWith('invite_shared', { method: 'copy_link', source: 'onboarding' });
  });

  it('"Done for now" finishes with how many times it was sent', async () => {
    finish.mockResolvedValue(true);
    const { shareDeps } = setup();
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Send invite' }));
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Copy link' }));
    await flush();
    expect(shareDeps.copy).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Done for now, open our Cocon' }));
    await flush();
    expect(finish).toHaveBeenCalledWith({ invitesSent: 2 });
  });

  it('tracks a renewed invite, and nothing when it was already there', async () => {
    const renewed = setup(fakeApi({ currentInvite: vi.fn().mockResolvedValue({ ok: true, data: { token, code: '482917', expires_at: 'x', created: true, renewed: true } }) }));
    await flush();
    expect(renewed.tracker.track).toHaveBeenCalledWith('invite_created', { source: 'onboarding', auto_renewed: true });
    cleanup();
    const again = setup(fakeApi({ currentInvite: vi.fn().mockResolvedValue({ ok: true, data: { token, code: '482917', expires_at: 'x', created: false, renewed: false } }) }));
    await flush();
    expect(again.tracker.track).not.toHaveBeenCalledWith('invite_created', expect.anything());
  });

  it('says when the invite could not be made, and tries again', async () => {
    const currentInvite = vi.fn().mockResolvedValueOnce({ ok: false, error: 'failed' });
    const { api } = setup(fakeApi({ currentInvite }));
    await flush();
    expect(screen.getByRole('alert').textContent).toBe("Couldn't make your invite. Try again.");
    currentInvite.mockResolvedValueOnce({ ok: true, data: { token, code: '482917', expires_at: 'x', created: false, renewed: false } });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await flush();
    expect(api.currentInvite).toHaveBeenCalledTimes(2);
    expect(screen.getByText('482 917')).toBeTruthy();
  });
});
