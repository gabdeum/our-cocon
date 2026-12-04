// Spec 003 User Stories 2 and 3, FR-006, spec 033, spec 029 US3 and spec 092 (Delete my account for the owner): Menu › Family (members, my color, your account).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ToastProvider } from '../../lib/toast';
import { FamilyPage, FamilySettings, type FamilySettingsProps } from './FamilySettings';
import { alex, fakeApi, fakeTracker, family, flush, gabriel, james, mia, last } from '../../test/fakes';
import { expectAccessible } from '../../test/axe';

vi.mock('expo-linking', () => ({ createURL: (p: string) => p }));
vi.mock('expo-clipboard', () => ({ setStringAsync: vi.fn() }));
afterEach(cleanup);

function setup(props: Partial<FamilySettingsProps> = {}, api = fakeApi()) {
  const tracker = fakeTracker();
  const onChanged = vi.fn();
  const onSignOut = vi.fn();
  const shareDeps = { share: vi.fn().mockResolvedValue(undefined), copy: vi.fn() };
  render(
    <FamilySettings me={gabriel} family={family} members={[gabriel, alex, mia]} api={api} tracker={tracker} onChanged={onChanged} onSignOut={onSignOut} shareDeps={shareDeps} {...props} />,
    { wrapper: ToastProvider },
  );
  return { api, tracker, onChanged, onSignOut, shareDeps };
}

it('spec 029 US3: the Family page, back to the Menu', () => {
  const onBack = vi.fn();
  render(
    <ToastProvider>
      <FamilyPage me={gabriel} family={family} members={[gabriel, alex, james]} api={fakeApi()} tracker={fakeTracker()} onChanged={vi.fn()} onSignOut={vi.fn()} onBack={onBack} />
    </ToastProvider>,
  );
  expect(screen.getByRole('heading', { name: 'Family' })).toBeTruthy();
  expect(screen.getByText("Who's in the family, and your own account.")).toBeTruthy();
  const headings = screen.getAllByRole('heading').map((h) => h.textContent);
  expect(headings).toEqual(['Family', 'Members', 'My color', 'Your account']);
  expect(screen.getByRole('button', { name: 'Invite someone' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Add without app' })).toBeTruthy();
  expect(screen.getByRole('link', { name: /Your name/ }).textContent).toContain('Gabriel');
  expect(screen.getByRole('button', { name: 'Sign out' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Back to Menu' }));
  expect(onBack).toHaveBeenCalledOnce();
});

it('lists members in join order with their role', () => {
  setup();
  expect(screen.getByRole('heading', { name: 'Members' })).toBeTruthy();
  expect(screen.getByText('Owner')).toBeTruthy();
  expect(screen.getAllByText('Can edit')).toHaveLength(2);
  // Gabriel also shows in Account › Your name, after the list.
  const [first, , third] = ['Gabriel', 'Alex', 'Mia'].map((n) => screen.getAllByText(n)[0]);
  expect(first && third && first.compareDocumentPosition(third) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(screen.getAllByText('G').length).toBeGreaterThan(0);
});

describe('Invite someone (US2; spec 086)', () => {
  it('shows the family invite in a sheet: QR code, code, how long it works', async () => {
    const { api, tracker } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Invite someone' }));
    await flush();
    expect(api.currentInvite).toHaveBeenCalledWith(undefined);
    expect(screen.getByRole('img', { name: 'QR code to scan in person' })).toBeTruthy();
    expect(screen.getByText('482 917')).toBeTruthy();
    expect(screen.getByText(/^Works for 24 hours · /)).toBeTruthy();
    expect(tracker.track).toHaveBeenCalledWith('invite_created', { source: 'settings', auto_renewed: false });
    // Spec 030 SC-001.
    await expectAccessible();
  });

  it('sends it through the share sheet and tracks it', async () => {
    const { tracker, shareDeps } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Invite someone' }));
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Send invite' }));
    await flush();
    expect(shareDeps.share).toHaveBeenCalledWith({ message: `Join The Demanges on Our Cocon: ${window.location.origin}/join/${'a'.repeat(43)}` });
    expect(tracker.track).toHaveBeenCalledWith('invite_shared', { method: 'share_sheet', source: 'settings' });
  });

  it('copies the link (FR-007)', async () => {
    const { tracker, shareDeps } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Invite someone' }));
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Copy link' }));
    await flush();
    expect(shareDeps.copy).toHaveBeenCalledWith(`${window.location.origin}/join/${'a'.repeat(43)}`);
    expect(screen.getByText('Link copied')).toBeTruthy();
    expect(tracker.track).toHaveBeenCalledWith('invite_shared', { method: 'copy_link', source: 'settings' });
  });

  it('stops the invite (FR-002)', async () => {
    const { api } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Invite someone' }));
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Stop this invite' }));
    await flush();
    expect(api.revokeInvite).toHaveBeenCalledWith(undefined);
    expect(screen.getByText('Invite stopped. That code and link no longer work.')).toBeTruthy();
    expect(screen.queryByText('482 917')).toBeNull();
  });

  it('opening it again makes nothing new, so nothing is tracked', async () => {
    const { tracker } = setup({}, fakeApi({ currentInvite: vi.fn().mockResolvedValue({ ok: true, data: { token: 'a'.repeat(43), code: '482917', expires_at: 'x', created: false, renewed: false } }) }));
    fireEvent.click(screen.getByRole('button', { name: 'Invite someone' }));
    await flush();
    expect(tracker.track).not.toHaveBeenCalled();
  });

  it('is there for every member, not just the owner', () => {
    setup({ me: alex });
    expect(screen.getByRole('button', { name: 'Invite someone' })).toBeTruthy();
  });

  it('copies the link where sharing is not available', async () => {
    const copy = vi.fn();
    setup({ shareDeps: { share: vi.fn().mockRejectedValue(new Error('unsupported')), copy } });
    fireEvent.click(screen.getByRole('button', { name: 'Invite someone' }));
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Send invite' }));
    await flush();
    expect(copy).toHaveBeenCalled();
    expect(screen.getByText('Invite link copied. Send it to them by message.')).toBeTruthy();
  });
});

describe('managing members (US3)', () => {
  it('lets the owner remove a member after confirming', async () => {
    const { api, tracker, onChanged } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Alex, Has the app, Can edit' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove from family' }));
    expect(screen.getByText('Remove Alex from the family?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    await flush();
    expect(api.removeMember).toHaveBeenCalledWith('u-alex');
    expect(tracker.track).toHaveBeenCalledWith('member_removed', {});
    expect(onChanged).toHaveBeenCalled();
  });

  it('lets the owner hand over ownership', async () => {
    const { api } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Mia, Has the app, Can edit' }));
    fireEvent.click(screen.getByRole('button', { name: 'Make owner' }));
    expect(screen.getByText('Make Mia the owner?')).toBeTruthy();
    const buttons = screen.getAllByRole('button', { name: 'Make owner' });
    fireEvent.click(last(buttons));
    await flush();
    expect(api.makeOwner).toHaveBeenCalledWith('u-mia');
  });

  it("doesn't let the owner open their own row (hand over first)", () => {
    setup();
    expect(screen.queryByRole('button', { name: 'Gabriel, Has the app, Owner' })).toBeNull();
  });

  it('shows members without letting other members manage them', () => {
    setup({ me: alex });
    expect(screen.queryByRole('button', { name: 'Mia, Has the app, Can edit' })).toBeNull();
    expect(screen.getByText('Mia')).toBeTruthy();
  });
});

describe('Account (FR-006)', () => {
  it('lets the owner delete the family after confirming', async () => {
    const { api, tracker, onChanged } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Delete family' }));
    expect(screen.getByText('Delete “The Demanges”?')).toBeTruthy();
    expect(screen.getByText("This removes the family and everything in it for all 3 members. This can't be undone.")).toBeTruthy();
    const buttons = screen.getAllByRole('button', { name: 'Delete family' });
    fireEvent.click(last(buttons));
    await flush();
    expect(api.deleteFamily).toHaveBeenCalled();
    expect(tracker.track).toHaveBeenCalledWith('family_deleted', { member_count: 3 });
    expect(onChanged).toHaveBeenCalled();
  });

  it('lets a member delete their account, then signs them out', async () => {
    const { api, tracker, onSignOut } = setup({ me: alex });
    expect(screen.queryByRole('button', { name: 'Delete family' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Delete my account' }));
    expect(screen.getByText('Delete your account?')).toBeTruthy();
    const buttons = screen.getAllByRole('button', { name: 'Delete my account' });
    fireEvent.click(last(buttons));
    await flush();
    expect(api.deleteMyAccount).toHaveBeenCalled();
    expect(tracker.track).toHaveBeenCalledWith('account_deleted', { was_owner: false, family_deleted: false });
    expect(onSignOut).toHaveBeenCalled();
  });

  it('spec 092 US1: the owner deletes their account; the member who joined first becomes the owner', async () => {
    const { api, tracker, onSignOut } = setup({ members: [gabriel, mia, alex, james] });
    // Delete family stays, above Delete my account.
    const links = screen.getAllByRole('button', { name: /^Delete (family|my account)$/ }).map((b) => b.textContent);
    expect(links).toEqual(['Delete family', 'Delete my account']);
    fireEvent.click(screen.getByRole('button', { name: 'Delete my account' }));
    expect(screen.getByText('Delete your account?')).toBeTruthy();
    expect(screen.getByText("Alex becomes the owner. Your family keeps the Cocon and everything in it. You'll be signed out on every device.")).toBeTruthy();
    fireEvent.click(last(screen.getAllByRole('button', { name: 'Delete my account' })));
    await flush();
    expect(api.deleteMyAccount).toHaveBeenCalled();
    expect(tracker.track).toHaveBeenCalledWith('account_deleted', { was_owner: true, family_deleted: false });
    expect(onSignOut).toHaveBeenCalled();
  });

  it('spec 092 US2: the last member with the app deletes their account and the Cocon', async () => {
    const { tracker } = setup({ members: [gabriel, james] });
    fireEvent.click(screen.getByRole('button', { name: 'Delete my account' }));
    expect(screen.getByText('Delete your account and your Cocon?')).toBeTruthy();
    expect(screen.getByText("Your account and your whole Cocon, with all its recipes, plans, reminders and lists, are deleted. This can't be undone.")).toBeTruthy();
    fireEvent.click(last(screen.getAllByRole('button', { name: 'Delete my account' })));
    await flush();
    expect(tracker.track).toHaveBeenCalledWith('account_deleted', { was_owner: true, family_deleted: true });
  });

  it('spec 095 FR-017: a subscriber hears the App Store subscription goes on, with Manage subscription', () => {
    const onManageSubscription = vi.fn();
    setup({ me: alex, onManageSubscription });
    fireEvent.click(screen.getByRole('button', { name: 'Delete my account' }));
    expect(screen.getByText(/Your App Store subscription doesn't stop by itself\. Cancel it in Settings › Apple Account › Subscriptions\./)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Manage subscription' }));
    expect(onManageSubscription).toHaveBeenCalled();
  });

  it('spec 092: a failed deletion keeps them signed in and says so', async () => {
    const api = fakeApi();
    api.deleteMyAccount = vi.fn().mockResolvedValue({ ok: false, error: 'failed' });
    const { onSignOut, tracker } = setup({}, api);
    fireEvent.click(screen.getByRole('button', { name: 'Delete my account' }));
    fireEvent.click(last(screen.getAllByRole('button', { name: 'Delete my account' })));
    await flush();
    expect(screen.getByText("Couldn't save. Try again.")).toBeTruthy();
    expect(onSignOut).not.toHaveBeenCalled();
    expect(tracker.track).not.toHaveBeenCalledWith('account_deleted', expect.anything());
  });

  it('keeps everything when the dialog is cancelled', () => {
    const { api } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Delete family' }));
    fireEvent.click(screen.getByRole('button', { name: 'Keep it' }));
    expect(api.deleteFamily).not.toHaveBeenCalled();
  });

  it('signs out, and says so (signed_out)', () => {
    const { onSignOut, tracker } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(onSignOut).toHaveBeenCalled();
    expect(tracker.track).toHaveBeenCalledWith('signed_out', {});
  });

  it('changes my name', async () => {
    const { api, onChanged } = setup();
    fireEvent.click(screen.getByRole('link', { name: /Your name/ }));
    fireEvent.change(last(screen.getAllByLabelText('Your name')), { target: { value: 'Gabe' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await flush();
    expect(api.setDisplayName).toHaveBeenCalledWith('Gabe');
    expect(onChanged).toHaveBeenCalled();
  });
});

describe('Family name (032-later L187)', () => {
  it('lets the owner rename the family', async () => {
    const { api, onChanged } = setup();
    fireEvent.click(screen.getByRole('link', { name: /Family name/ }));
    fireEvent.change(last(screen.getAllByLabelText('Family name')), { target: { value: 'The Dupont Cocon' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await flush();
    expect(api.renameFamily).toHaveBeenCalledWith('The Dupont Cocon');
    expect(onChanged).toHaveBeenCalled();
  });

  it('asks for a name, and says when saving failed, inside the sheet', async () => {
    const api = fakeApi({ renameFamily: vi.fn().mockResolvedValue({ ok: false, error: 'failed' }) });
    const { onChanged } = setup({}, api);
    fireEvent.click(screen.getByRole('link', { name: /Family name/ }));
    fireEvent.change(last(screen.getAllByLabelText('Family name')), { target: { value: '  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await flush();
    expect(screen.getByText('Give your family a name.')).toBeTruthy();
    expect(api.renameFamily).not.toHaveBeenCalled();
    fireEvent.change(last(screen.getAllByLabelText('Family name')), { target: { value: 'Dupont' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await flush();
    expect(screen.getByText("Couldn't save. Try again.")).toBeTruthy();
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('shows the name to other members without letting them change it', () => {
    setup({ me: alex });
    expect(screen.queryByRole('link', { name: /Family name/ })).toBeNull();
    expect(screen.getByText(family.name)).toBeTruthy();
  });
});

describe('when something fails', () => {
  it('says an invite could not be created, or that there were too many', async () => {
    setup({}, fakeApi({ currentInvite: vi.fn().mockResolvedValue({ ok: false, error: 'failed' }) }));
    fireEvent.click(screen.getByRole('button', { name: 'Invite someone' }));
    await flush();
    expect(screen.getByText("Couldn't create an invite. Try again.")).toBeTruthy();
    cleanup();
    setup({}, fakeApi({ currentInvite: vi.fn().mockResolvedValue({ ok: false, error: 'rate_limited' }) }));
    fireEvent.click(screen.getByRole('button', { name: 'Invite someone' }));
    await flush();
    expect(screen.getByText('Too many tries. Wait a minute, then try again.')).toBeTruthy();
  });

  it('says a removal could not be saved, and reloads nothing', async () => {
    const { onChanged, tracker } = setup({}, fakeApi({ removeMember: vi.fn().mockResolvedValue({ ok: false, error: 'failed' }) }));
    fireEvent.click(screen.getByRole('button', { name: 'Alex, Has the app, Can edit' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove from family' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    await flush();
    expect(screen.getByText("Couldn't save. Try again.")).toBeTruthy();
    expect(onChanged).not.toHaveBeenCalled();
    expect(tracker.track).not.toHaveBeenCalled();
  });

  it('asks for a name before saving it', async () => {
    const { api } = setup();
    fireEvent.click(screen.getByRole('link', { name: /Your name/ }));
    fireEvent.change(last(screen.getAllByLabelText('Your name')), { target: { value: '  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await flush();
    expect(screen.getByText('Add your name so your family knows who you are.')).toBeTruthy();
    expect(api.setDisplayName).not.toHaveBeenCalled();
  });
});

describe('Offline (spec 004)', () => {
  it('stays readable but disables every change; sign out still works', () => {
    const { api, onSignOut } = setup({ readOnly: true });
    expect(screen.getByText('Alex')).toBeTruthy();
    const invite = screen.getByRole('button', { name: 'Invite someone' });
    expect(invite.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(invite);
    expect(api.currentInvite).not.toHaveBeenCalled();
    // Member rows and "Your name" can't be opened.
    expect(screen.queryByRole('button', { name: 'Alex, Has the app, Can edit' })).toBeNull();
    expect(screen.queryByRole('link', { name: /Your name/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Delete family' }).getAttribute('aria-disabled')).toBe('true');
    expect(screen.getByRole('button', { name: 'Delete my account' }).getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(onSignOut).toHaveBeenCalled();
  });
});

describe('members without the app (spec 033)', () => {
  const everyone = [gabriel, alex, mia, james];

  it('reads "James · Added by Gabriel · No account" (US1.1)', () => {
    setup({ members: everyone });
    expect(screen.getByRole('button', { name: 'James, Added by Gabriel, No account' })).toBeTruthy();
    expect(screen.getAllByText('Has the app')).toHaveLength(3);
    expect(screen.getByText("Add kids or anyone who won't use the app. They get a color in the calendar, and you choose who takes them to things.")).toBeTruthy();
  });

  it('adds someone with the first free color, and tracks it', async () => {
    const { api, tracker, onChanged } = setup({ members: everyone });
    fireEvent.click(screen.getByRole('button', { name: 'Add without app' }));
    expect(screen.getByText('Add a family member')).toBeTruthy();
    // Honey, rose, sky and mint are taken: lilac is picked, free ones come first.
    expect(screen.getByRole('radio', { name: 'Lilac, picked' }).getAttribute('aria-checked')).toBe('true');
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Rosie' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    await flush();
    expect(api.addManagedMember).toHaveBeenCalledWith('Rosie', 'lilac');
    expect(tracker.track).toHaveBeenCalledWith('member_added_without_app', {});
    expect(onChanged).toHaveBeenCalled();
  });

  it('asks for a name', async () => {
    const { api } = setup({ members: everyone });
    fireEvent.click(screen.getByRole('button', { name: 'Add without app' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    await flush();
    expect(screen.getByText('Give them a name.')).toBeTruthy();
    expect(api.addManagedMember).not.toHaveBeenCalled();
  });

  it('lets any member manage James, and invite him as himself', async () => {
    const { api, shareDeps } = setup({ me: alex, members: everyone });
    fireEvent.click(screen.getByRole('button', { name: 'James, Added by Gabriel, No account' }));
    fireEvent.click(screen.getByRole('button', { name: 'Invite James' }));
    await flush();
    expect(api.currentInvite).toHaveBeenCalledWith('m-james');
    expect(screen.getByRole('heading', { name: 'Invite James' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Send invite' }));
    await flush();
    expect(shareDeps.share).toHaveBeenCalledWith({ message: expect.stringContaining('Join The Demanges on Our Cocon as James: ') });
  });

  it('removes James after confirming', async () => {
    const { api } = setup({ me: alex, members: everyone });
    fireEvent.click(screen.getByRole('button', { name: 'James, Added by Gabriel, No account' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    await flush();
    expect(api.managedMemberUpcomingEvents).toHaveBeenCalledWith('m-james');
    expect(screen.getByText('Remove James?')).toBeTruthy();
    fireEvent.click(last(screen.getAllByRole('button', { name: 'Remove' })));
    await flush();
    expect(api.removeManagedMember).toHaveBeenCalledWith('m-james');
  });

  it("says James's upcoming events move to Everyone (spec 035, 032-later L78)", async () => {
    const api = fakeApi({ managedMemberUpcomingEvents: vi.fn().mockResolvedValue({ ok: true, data: 4 }) });
    setup({ me: alex, members: everyone }, api);
    fireEvent.click(screen.getByRole('button', { name: 'James, Added by Gabriel, No account' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    await flush();
    expect(screen.getByText("Move James's 4 upcoming events to Everyone?")).toBeTruthy();
    expect(screen.getByText('Their past events stay on the calendar. Their name and color come off the family list.')).toBeTruthy();
    fireEvent.click(last(screen.getAllByRole('button', { name: 'Remove' })));
    await flush();
    expect(api.removeManagedMember).toHaveBeenCalledWith('m-james');
  });

  it('counts one upcoming event in the singular', async () => {
    const api = fakeApi({ managedMemberUpcomingEvents: vi.fn().mockResolvedValue({ ok: true, data: 1 }) });
    setup({ me: alex, members: everyone }, api);
    fireEvent.click(screen.getByRole('button', { name: 'James, Added by Gabriel, No account' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    await flush();
    expect(screen.getByText("Move James's 1 upcoming event to Everyone?")).toBeTruthy();
  });

  it("doesn't ask without the count, and says it couldn't", async () => {
    const api = fakeApi({ managedMemberUpcomingEvents: vi.fn().mockResolvedValue({ ok: false, error: 'failed' }) });
    setup({ me: alex, members: everyone }, api);
    fireEvent.click(screen.getByRole('button', { name: 'James, Added by Gabriel, No account' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    await flush();
    expect(screen.queryByText('Remove James?')).toBeNull();
    expect(screen.getByText("Couldn't save. Try again.")).toBeTruthy();
  });
});

describe('My color (spec 033 US3)', () => {
  it('picks a free color; taken ones show who has them and can’t be picked', async () => {
    const { api, tracker, onChanged } = setup({ me: alex, members: [gabriel, alex, mia, james] });
    const group = screen.getByRole('radiogroup', { name: 'My color' });
    expect(group).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Rose, your color' }).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(screen.getByRole('radio', { name: 'Honey, taken' }));
    expect(api.setMemberColor).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('radio', { name: 'Lilac, free' }));
    await flush();
    expect(api.setMemberColor).toHaveBeenCalledWith(alex.id, 'lilac');
    expect(tracker.track).toHaveBeenCalledWith('member_color_changed', { color: 'lilac' });
    expect(onChanged).toHaveBeenCalled();
  });

  it('says when someone else just took it', async () => {
    const api = fakeApi({ setMemberColor: vi.fn().mockResolvedValue({ ok: false, error: 'color_taken' }) });
    setup({}, api);
    fireEvent.click(screen.getByRole('radio', { name: 'Lilac, free' }));
    await flush();
    expect(screen.getByText('Someone else just took that color. Pick another.')).toBeTruthy();
  });
});

// Spec 080 FR-008: the Founders' circle row, for founders only, and leaving it.
describe("Founders' circle", () => {
  const founder = { ...family, founders_joined_at: '2026-11-01T10:00:00Z' };

  it('is not there for a household that is not in the circle', () => {
    setup();
    expect(screen.queryByRole('heading', { name: "Founders' circle" })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Leave the circle' })).toBeNull();
  });

  it('is not there once the household left', () => {
    setup({ family: { ...founder, founders_left_at: '2026-11-20T10:00:00Z' } });
    expect(screen.queryByRole('heading', { name: "Founders' circle" })).toBeNull();
  });

  it('shows between My color and Your account for a founder, for any member', () => {
    setup({ me: alex, family: founder });
    const headings = screen.getAllByRole('heading').map((h) => h.textContent);
    expect(headings).toEqual(['Members', 'My color', "Founders' circle", 'Your account']);
    expect(screen.getByText('Your family is a founder')).toBeTruthy();
    expect(screen.getByText('A 2-minute check-in every 2 weeks')).toBeTruthy();
  });

  it('asks before leaving, then leaves and tracks the days in the circle', async () => {
    const { api, tracker, onChanged } = setup({ family: founder });
    fireEvent.click(screen.getByRole('button', { name: 'Leave the circle' }));
    expect(screen.getByText("Leave the Founders' circle?")).toBeTruthy();
    expect(screen.getByText("Check-ins stop, and your place goes to nobody else. Free time you've already earned stays.")).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Leave' }));
    await flush();
    expect(api.leaveFoundersCircle).toHaveBeenCalledOnce();
    expect(tracker.track).toHaveBeenCalledWith('founders_left', { days_in_circle: 12 });
    expect(onChanged).toHaveBeenCalled();
    await expectAccessible();
  });

  it('"Stay" keeps the household in the circle', () => {
    const { api } = setup({ family: founder });
    fireEvent.click(screen.getByRole('button', { name: 'Leave the circle' }));
    fireEvent.click(screen.getByRole('button', { name: 'Stay' }));
    expect(api.leaveFoundersCircle).not.toHaveBeenCalled();
    expect(screen.queryByText("Leave the Founders' circle?")).toBeNull();
  });

  it('says so when leaving fails', async () => {
    const { tracker } = setup({ family: founder }, fakeApi({ leaveFoundersCircle: vi.fn().mockResolvedValue({ ok: false, error: 'failed' }) }));
    fireEvent.click(screen.getByRole('button', { name: 'Leave the circle' }));
    fireEvent.click(screen.getByRole('button', { name: 'Leave' }));
    await flush();
    expect(screen.getByText("Couldn't save. Try again.")).toBeTruthy();
    expect(tracker.track).not.toHaveBeenCalledWith('founders_left', expect.anything());
  });

  it('can’t be left offline', () => {
    setup({ family: founder, readOnly: true });
    expect(screen.getByRole('button', { name: 'Leave the circle' }).getAttribute('aria-disabled')).toBe('true');
  });
});
