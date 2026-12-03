// @vitest-environment node
// Spec 045 FR-009 against local Supabase: "Delete my account" goes through the delete-account Edge
// Function, which deletes as the member (the database's own checks still apply) and queues their
// Sign in with Apple token to be revoked. Locally Apple isn't set up, so the token stays queued.
// Skipped with a notice when Supabase isn't running locally.
import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '@cocon/schemas';
import { clientOptions as options, localSupabase, signInPerson } from '../test/local-supabase';
import { familyApi } from './family';

const local = localSupabase();
if (!local && process.env.CI) throw new Error('Local Supabase must be running in CI for the delete account integration test');
if (!local) console.warn('delete-account.integration.test.ts skipped: local Supabase is not running (pnpm dev starts it).');

describe.skipIf(!local)('deleting an account, against local Supabase', () => {
  const { url, anonKey, serviceKey } = local ?? { url: '', anonKey: '', serviceKey: '' };
  const admin = createClient<Database>(url, serviceKey, options);
  const run = randomUUID().slice(0, 8);
  const userIds: string[] = [];
  const person = (name: string) => signInPerson(admin, url, anonKey, `delete-${name}-${run}@example.com`, userIds);

  // Deleting a person queues their Apple token; clear what this run queued.
  const clearQueue = async (id: string) => {
    const { data } = await admin.rpc('apple_tokens_to_revoke', { p_user: id });
    for (const q of data ?? []) await admin.rpc('apple_revocation_tried', { p_id: q.id, p_revoked: true });
  };

  afterAll(async () => {
    for (const id of userIds) {
      await admin.auth.admin.deleteUser(id);
      await clearQueue(id);
    }
  });

  it("deletes the account and queues its Apple token for revoking", async () => {
    const eva = await person('eva');
    const { data: user } = await eva.auth.getUser();
    const id = user.user?.id ?? '';
    expect((await admin.rpc('apple_keep_token', { p_user: id, p_token: `r-${run}` })).error).toBeNull();

    expect(await familyApi(eva).deleteMyAccount()).toEqual({ ok: true, data: undefined });
    expect((await admin.auth.admin.getUserById(id)).data.user).toBeNull();
    const { data: queued } = await admin.rpc('apple_tokens_to_revoke', { p_user: id });
    expect(queued?.map((q) => q.refresh_token)).toEqual([`r-${run}`]);
    await clearQueue(id);
  }, 30_000);

  it('SC-004 (spec 029, L71): a member who joined by invite deletes their account; what they made stays, by a former member', async () => {
    const [gabriel, alex] = await Promise.all([person('owner'), person('joined')]);
    const fam = await familyApi(gabriel).createFamily('Joined delete test', 'Gabriel');
    if (!fam.ok) throw new Error('No family');
    const invite = await gabriel.rpc('create_invite');
    if (invite.error) throw invite.error;
    expect((await alex.rpc('accept_invite', { token: invite.data, display_name: 'Alex' })).error).toBeNull();
    const id = (await alex.auth.getUser()).data.user?.id ?? '';
    // What a member leaves behind: a recipe, a ticked grocery, an event with a ticked checklist in its notes, a changed name.
    const recipe = await alex.from('recipes').insert({ family_id: fam.data, name: 'Alex soup' }).select('id').single();
    expect(recipe.error).toBeNull();
    expect((await alex.from('grocery_items').insert({ family_id: fam.data, name: 'onion', checked: true })).error).toBeNull();
    const event = await alex.rpc('save_event', {
      p_event: { title: 'Swim', notes: '- [ ] Towel', starts_on: '2026-11-03', ends_on: '2026-11-03', time_type: 'all_day', slots: [], visibility: 'family' },
      p_members: ['everyone'],
    });
    expect(event.error).toBeNull();
    expect((await alex.rpc('set_event_notes', { p_event: event.data ?? '', p_date: '2026-11-03', p_from: '- [ ] Towel', p_to: '- [x] Towel' })).data).toBe(true);
    expect((await alex.rpc('set_display_name', { display_name: 'Alex D' })).error).toBeNull();

    expect(await familyApi(alex).deleteMyAccount()).toEqual({ ok: true, data: undefined });
    expect((await admin.auth.admin.getUserById(id)).data.user).toBeNull();
    const { data: kept } = await gabriel.from('recipes').select('created_by').eq('id', recipe.data?.id ?? '').single();
    expect(kept).toEqual({ created_by: null });
    const { data: swim } = await gabriel.from('events').select('created_by').eq('id', event.data ?? '').single();
    expect(swim).toEqual({ created_by: null });
    await clearQueue(id);
  }, 30_000);

  it('spec 092 US1: the owner deletes their account; the member who joined takes over the Cocon', async () => {
    const [gabriel, alex] = await Promise.all([person('owner92'), person('heir92')]);
    const fam = await familyApi(gabriel).createFamily('Owner delete test', 'Gabriel');
    if (!fam.ok) throw new Error('No family');
    const invite = await gabriel.rpc('create_invite');
    if (invite.error) throw invite.error;
    expect((await alex.rpc('accept_invite', { token: invite.data, display_name: 'Alex' })).error).toBeNull();
    const gabrielId = (await gabriel.auth.getUser()).data.user?.id ?? '';
    const alexId = (await alex.auth.getUser()).data.user?.id ?? '';

    expect(await familyApi(gabriel).deleteMyAccount()).toEqual({ ok: true, data: undefined });
    expect((await admin.auth.admin.getUserById(gabrielId)).data.user).toBeNull();
    const { data: family } = await alex.from('families').select('owner_id').eq('id', fam.data).single();
    expect(family).toEqual({ owner_id: alexId });
    const { data: me } = await alex.from('members').select('role').eq('user_id', alexId).single();
    expect(me).toEqual({ role: 'owner' });
    await clearQueue(gabrielId);
  }, 30_000);

  it('spec 092 SC-001: the two last members deleting at once leave no Cocon behind', async () => {
    const [gabriel, alex] = await Promise.all([person('race-a'), person('race-b')]);
    const fam = await familyApi(gabriel).createFamily('Race delete test', 'Gabriel');
    if (!fam.ok) throw new Error('No family');
    const invite = await gabriel.rpc('create_invite');
    if (invite.error) throw invite.error;
    expect((await alex.rpc('accept_invite', { token: invite.data, display_name: 'Alex' })).error).toBeNull();

    const results = await Promise.all([gabriel.rpc('delete_my_account'), alex.rpc('delete_my_account')]);
    expect(results.map((r) => r.error)).toEqual([null, null]);
    const { count: families } = await admin.from('families').select('id', { count: 'exact', head: true }).eq('id', fam.data);
    const { count: members } = await admin.from('members').select('id', { count: 'exact', head: true }).eq('family_id', fam.data);
    expect([families, members]).toEqual([0, 0]);
  }, 30_000);

  it('spec 092: removing the heir while handing over never leaves a Cocon without exactly one owner', async () => {
    const [gabriel, alex, mia] = await Promise.all([person('lock-a'), person('lock-b'), person('lock-c')]);
    const fam = await familyApi(gabriel).createFamily('Lock test', 'Gabriel');
    if (!fam.ok) throw new Error('No family');
    for (const [who, name] of [[alex, 'Alex'], [mia, 'Mia']] as const) {
      const invite = await gabriel.rpc('create_invite');
      if (invite.error) throw invite.error;
      expect((await who.rpc('accept_invite', { token: invite.data, display_name: name })).error).toBeNull();
    }
    const alexId = (await alex.auth.getUser()).data.user?.id ?? '';
    // The owner, from two devices at once: remove Alex (who'd take over) and delete the account.
    await Promise.all([gabriel.rpc('remove_member', { member_id: alexId }), gabriel.rpc('delete_my_account')]);
    const { data: family } = await admin.from('families').select('owner_id').eq('id', fam.data).maybeSingle();
    const { data: owners } = await admin.from('members').select('user_id').eq('family_id', fam.data).eq('role', 'owner');
    expect(family).not.toBeNull();
    expect(owners?.map((o) => o.user_id)).toEqual([family?.owner_id]);
  }, 30_000);
});

