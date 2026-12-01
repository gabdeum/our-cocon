// Spec 003 User Story 2: joining from an invite link.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Join, type JoinViewer } from './Join';
import { fakeApi, fakeTracker, flush, last } from '../../test/fakes';
import { expectAccessible } from '../../test/axe';

vi.mock('expo-linking', () => ({ createURL: (p: string) => p }));
afterEach(cleanup);

const token = 'a'.repeat(43);
const auth = { signInWithOtp: vi.fn(), signInWithOAuth: vi.fn() };
const newcomer: JoinViewer = { kind: 'signedIn', name: 'Alex', ownFamily: null };

function setup(viewer: JoinViewer, api = fakeApi()) {
  const tracker = fakeTracker();
  const onJoined = vi.fn();
  render(<Join token={token} viewer={viewer} api={api} auth={auth} tracker={tracker} onJoined={onJoined} onOpenApp={vi.fn()} />);
  return { api, tracker, onJoined };
}

it('shows who invited a signed-out visitor, with sign-in that returns here', async () => {
  setup({ kind: 'signedOut' });
  await flush();
  expect(screen.getByRole('heading', { name: 'Join The Demanges' })).toBeTruthy();
  expect(screen.getByText('Gabriel invited you to share recipes and groceries.')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Continue with Google' })).toBeTruthy();
});

it('joins as "Can edit" and tracks how long the invite waited (US2.1)', async () => {
  const { api, tracker, onJoined } = setup(newcomer);
  await flush();
  fireEvent.click(screen.getByRole('button', { name: 'Join The Demanges' }));
  await flush();
  expect(api.acceptInvite).toHaveBeenCalledWith(token, 'Alex', false);
  expect(tracker.track).toHaveBeenCalledWith('invite_accepted', { days_since_sent: 2 });
  expect(tracker.track).toHaveBeenCalledWith('invite_lookup', { result: 'found', via: 'link' });
  expect(onJoined).toHaveBeenCalled();
});

describe('expired invites (US2.2)', () => {
  it('shows the expired message for an old or used link', async () => {
    const { tracker } = setup(newcomer, fakeApi({ inviteStatus: vi.fn().mockResolvedValue({ ok: true, data: { status: 'expired' } }) }));
    await flush();
    expect(screen.getByText('This invite has expired. Ask for a new one.')).toBeTruthy();
    expect(tracker.track).toHaveBeenCalledWith('invite_lookup', { result: 'expired', via: 'link' });
    expect(tracker.track).toHaveBeenCalledTimes(1);
    // Spec 030 SC-001.
    await expectAccessible();
  });

  it('treats a malformed link the same way, without asking the server', async () => {
    const api = fakeApi();
    render(<Join token="nope" viewer={newcomer} api={api} auth={auth} tracker={fakeTracker()} onJoined={vi.fn()} onOpenApp={vi.fn()} />);
    await flush();
    expect(screen.getByText('This invite has expired. Ask for a new one.')).toBeTruthy();
    expect(api.inviteStatus).not.toHaveBeenCalled();
  });

  it('shows it when the invite runs out before Join is pressed', async () => {
    setup(newcomer, fakeApi({ acceptInvite: vi.fn().mockResolvedValue({ ok: false, error: 'invite_expired' }) }));
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Join The Demanges' }));
    await flush();
    expect(screen.getByText('This invite has expired. Ask for a new one.')).toBeTruthy();
  });
});

describe('already in a family', () => {
  it('confirms before replacing a family of one', async () => {
    const { api } = setup({ kind: 'signedIn', name: 'Sam', ownFamily: { name: "Sam's", memberCount: 1 } });
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Join The Demanges' }));
    await flush();
    expect(api.acceptInvite).not.toHaveBeenCalled();
    expect(screen.getByRole('alertdialog')).toBeTruthy();
    expect(screen.getByText('Leave “Sam\'s” and join “The Demanges”?')).toBeTruthy();
    expect(screen.getByText("Your family “Sam's” and everything in it will be deleted. This can't be undone.")).toBeTruthy();
    const buttons = screen.getAllByRole('button', { name: 'Join The Demanges' });
    fireEvent.click(last(buttons));
    await flush();
    expect(api.acceptInvite).toHaveBeenCalledWith(token, 'Sam', true);
  });

  it('cannot leave a family that has other people: one Cocon per person (spec 084)', async () => {
    const { api } = setup({ kind: 'signedIn', name: 'Lou', ownFamily: { name: "Lou's", memberCount: 2 } });
    await flush();
    expect(screen.getByText("You're already in Lou's. One Cocon per person for now.")).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Open my Cocon' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Join The Demanges' })).toBeNull();
    expect(api.acceptInvite).not.toHaveBeenCalled();
  });
});

it('joins as James from his own link, keeping his member (spec 033 US1.2)', async () => {
  const api = fakeApi({
    inviteStatus: vi.fn().mockResolvedValue({ ok: true, data: { status: 'valid', family_name: 'The Demanges', inviter_name: 'Gabriel', member_name: 'James' } }),
    acceptInvite: vi.fn().mockResolvedValue({ ok: true, data: { days_since_sent: 1, days_since_added: 30 } }),
  });
  const { tracker, onJoined } = setup({ kind: 'signedIn', name: 'Jim', ownFamily: null }, api);
  await flush();
  expect(screen.getByText("You'll join as James, with the same color and events.")).toBeTruthy();
  expect(screen.queryByLabelText('Your name')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Join as James' }));
  await flush();
  expect(api.acceptInvite).toHaveBeenCalledWith(token, 'James', false);
  expect(tracker.track).toHaveBeenCalledWith('invite_accepted', { days_since_sent: 1 });
  expect(tracker.track).toHaveBeenCalledWith('managed_member_linked', { days_since_added: 30 });
  expect(onJoined).toHaveBeenCalled();
});
