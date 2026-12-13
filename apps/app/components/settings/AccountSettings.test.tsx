// Spec 100 FR-003 (design/ui/OC-MenuSettings.md › Your account): my name, my color, sign out and the
// deletions, moved from Family as they were (specs 003 FR-006, 029 US3, 033 US3, 092, 095 FR-017).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ToastProvider } from '../../lib/toast';
import { AccountPage, AccountSettings, type AccountSettingsProps } from './AccountSettings';
import { alex, fakeApi, fakeTracker, family, flush, gabriel, james, mia, last } from '../../test/fakes';
import { expectAccessible } from '../../test/axe';

afterEach(cleanup);

function setup(props: Partial<AccountSettingsProps> = {}, api = fakeApi()) {
  const tracker = fakeTracker();
  const onChanged = vi.fn();
  const onSignOut = vi.fn();
  render(<AccountSettings me={gabriel} family={family} members={[gabriel, alex, mia]} api={api} tracker={tracker} onChanged={onChanged} onSignOut={onSignOut} {...props} />, {
    wrapper: ToastProvider,
  });
  return { api, tracker, onChanged, onSignOut };
}

it('the page: back to the Menu, "Just for you", the header, About you, Your color, then sign out and deletions', async () => {
  const onBack = vi.fn();
  render(
    <ToastProvider>
      <AccountPage me={gabriel} family={family} members={[gabriel, alex, james]} api={fakeApi()} tracker={fakeTracker()} onChanged={vi.fn()} onSignOut={vi.fn()} onBack={onBack} />
    </ToastProvider>,
  );
  expect(screen.getByRole('heading', { name: 'Your account, just for you' })).toBeTruthy();
  expect(screen.getByText('Owner of your Cocon')).toBeTruthy();
  expect(screen.getAllByRole('heading').map((h) => h.textContent)).toEqual(['Your account', 'About you', 'Your color']);
  expect(screen.getByRole('link', { name: /Your name/ }).textContent).toContain('Gabriel');
  expect(screen.getByText('How the family sees you')).toBeTruthy();
  expect(screen.getByText('Your plans and to-dos show in this color for everyone.')).toBeTruthy();
  expect(screen.getByText('Only the owner sees Delete family. It removes the family and everything in it for everyone.')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Back to Menu' }));
  expect(onBack).toHaveBeenCalledOnce();
  await expectAccessible();
});

it('a member: "Can edit", no Delete family and no owner hint', () => {
  setup({ me: alex });
  expect(screen.getByText('Can edit')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Delete family' })).toBeNull();
  expect(screen.queryByText(/Only the owner sees Delete family/)).toBeNull();
});

describe('Sign out and deletions (spec 003 FR-006, 092)', () => {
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
    // Spec 100: Delete family comes last, owner only.
    const links = screen.getAllByRole('button', { name: /^Delete (family|my account)$/ }).map((b) => b.textContent);
    expect(links).toEqual(['Delete my account', 'Delete family']);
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
    expect(screen.getByText("Your account and your whole Cocon, with all its recipes, plans, to-dos and lists, are deleted. This can't be undone.")).toBeTruthy();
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

describe('Your color (spec 033 US3)', () => {
  it('picks a free color; taken ones show who has them and can’t be picked', async () => {
    const { api, tracker, onChanged } = setup({ me: alex, members: [gabriel, alex, mia, james] });
    const group = screen.getByRole('radiogroup', { name: 'Your color' });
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

it('asks for a name before saving it', async () => {
  const { api } = setup();
  fireEvent.click(screen.getByRole('link', { name: /Your name/ }));
  fireEvent.change(last(screen.getAllByLabelText('Your name')), { target: { value: '  ' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await flush();
  expect(screen.getByText('Add your name so your family knows who you are.')).toBeTruthy();
  expect(api.setDisplayName).not.toHaveBeenCalled();
});

describe('Offline (spec 004)', () => {
  it('stays readable but disables every change; sign out still works', () => {
    const { onSignOut } = setup({ readOnly: true });
    expect(screen.queryByRole('link', { name: /Your name/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Delete family' }).getAttribute('aria-disabled')).toBe('true');
    expect(screen.getByRole('button', { name: 'Delete my account' }).getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(onSignOut).toHaveBeenCalled();
  });
});
