// @vitest-environment node
// Spec 106 against local Supabase: two members creating a link at once get one (SC-004); a guest's
// tick through the endpoint's function reaches another member's app within 2 s and reads "Ticked
// via the shared link" (SC-003, NC-9; also 032-later L233, spec 105's live tick); a member's change
// pings the guest's public topic (FR-006); Only me stops the link (FR-004, SC-001). Skipped with a
// notice when Supabase isn't running locally.
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createClient, type RealtimeChannel } from '@supabase/supabase-js';
import { ChangeEvent, familyChannel, type Database } from '@cocon/schemas';
import { createList, loadList, setListBody, updateList } from '@cocon/data';
import { clientOptions as options, localSupabase, signInPerson, type Client } from '../test/local-supabase';
import { createListShare, loadListShare, loadSharedListIds } from './list-share';
import { sharedListTopic } from './shared-list';

vi.mock('expo-clipboard', () => ({ setStringAsync: vi.fn() }));
vi.mock('expo-linking', () => ({ createURL: (p: string) => `ourcocon://${p}` }));

const local = localSupabase();
if (!local && process.env.CI) throw new Error('Local Supabase must be running in CI for the list share integration test');
if (!local) console.warn('list-share.integration.test.ts skipped: local Supabase is not running (pnpm dev starts it).');

describe.skipIf(!local)('a list shared by link against local Supabase', () => {
  const { url, anonKey, serviceKey } = local ?? { url: '', anonKey: '', serviceKey: '' };
  const admin = createClient<Database>(url, serviceKey, options);
  // The guest: no session, the anon key only.
  const guest = createClient<Database>(url, anonKey, options);
  const run = randomUUID().slice(0, 8);
  const userIds: string[] = [];
  const channels: { client: Client; channel: RealtimeChannel }[] = [];
  let alex: Client;
  let mia: Client;
  let familyId: string;
  let listId: string;

  /** Resolves once the channel has joined (or fails the test saying how it didn't). */
  const joined = (channel: RealtimeChannel) =>
    new Promise<void>((resolve, reject) => {
      channel.subscribe((status) => {
        if (status === 'SUBSCRIBED') resolve();
        else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') reject(new Error(status));
      });
      setTimeout(() => reject(new Error('NEVER JOINED')), 20_000);
    });

  beforeAll(async () => {
    [alex, mia] = await Promise.all([
      signInPerson(admin, url, anonKey, `list-share-alex-${run}@example.com`, userIds),
      signInPerson(admin, url, anonKey, `list-share-mia-${run}@example.com`, userIds),
    ]);
    const fam = await alex.rpc('create_family', { family_name: 'List share test', display_name: 'Alex' });
    if (fam.error) throw fam.error;
    familyId = fam.data;
    const invite = await alex.rpc('create_invite');
    if (invite.error) throw invite.error;
    const accepted = await mia.rpc('accept_invite', { token: invite.data, display_name: 'Mia' });
    if (accepted.error) throw accepted.error;
    const list = await createList(alex, familyId, { type: 'classic', name: 'Weekend jobs', visibility: 'family' }, '- [ ] Gutters\n- [ ] Bulbs');
    listId = list.id;
  }, 30_000);

  afterAll(async () => {
    for (const { client, channel } of channels) await client.removeChannel(channel);
    // The family first: its stopped link would refuse the user's deletion otherwise.
    await admin.from('families').delete().eq('id', familyId);
    for (const id of userIds) await admin.auth.admin.deleteUser(id);
  });

  it('SC-004: two members creating a link at once get the same link', async () => {
    const [a, b] = await Promise.all([createListShare(alex, listId, 'none', true), createListShare(mia, listId, 'none', true)]);
    expect(a.token).toBe(b.token);
    expect([a.created, b.created].filter(Boolean)).toHaveLength(1);
    expect(await loadListShare(mia, listId)).toMatchObject({ token: a.token, duration: 'none', can_edit: true, opened: { count: 0, names: [] } });
    expect(await loadSharedListIds(alex)).toEqual(new Set([listId]));
  });

  it('SC-003: a guest tick reaches another member within 2 s, "Ticked via the shared link"', async () => {
    const link = await loadListShare(alex, listId);
    if (!link) throw new Error('No link');
    // Mia has the list open. On a fresh Supabase (CI) the first messages can be lost: warm up with
    // Alex's own ticks until one reaches Mia, then time the guest's.
    let onGuestTick: ((at: number) => void) | null = null;
    let warm = false;
    await mia.realtime.setAuth();
    const live = mia.channel(familyChannel(familyId), { config: { private: true } });
    channels.push({ client: mia, channel: live });
    live.on('broadcast', { event: 'change' }, ({ payload }) => {
      const change = ChangeEvent.safeParse(payload);
      if (!change.success || change.data.id !== listId) return;
      if (onGuestTick) onGuestTick(performance.now());
      else warm = true;
    });
    await joined(live);
    for (let i = 0; i < 40 && !warm; i += 1) {
      const body = (await loadList(alex, listId))?.body ?? '';
      await setListBody(alex, listId, body, i % 2 ? body.replace('[x] Bulbs', '[ ] Bulbs') : body.replace('[ ] Bulbs', '[x] Bulbs'));
      await new Promise((r) => setTimeout(r, 500));
    }
    expect(warm, 'no live change reached Mia').toBe(true);

    const heard = new Promise<number>((resolve, reject) => {
      onGuestTick = resolve;
      setTimeout(() => reject(new Error('Mia never heard the guest tick')), 5000);
    });
    const read = await admin.rpc('shared_list', { p_token: link.token });
    const version = (read.data as { version: string }).version;
    const start = performance.now();
    const ticked = await admin.rpc('shared_list_tick', { p_token: link.token, p_line: 0, p_checked: true, p_version: version });
    expect(ticked.data).toBe('ok');
    expect((await heard) - start).toBeLessThan(2000);
    expect(await loadList(mia, listId)).toMatchObject({ edited_by: null, edited_via_link: true });
    expect((await loadList(mia, listId))?.body.startsWith('- [x] Gutters')).toBe(true);
  }, 60_000);

  it("FR-006: a member's change pings the guest's public topic, with no content", async () => {
    const link = await loadListShare(alex, listId);
    if (!link) throw new Error('No link');
    const pinged = new Promise<Record<string, unknown>>((resolve) => {
      const channel = guest.channel(sharedListTopic(link.token)).on('broadcast', { event: 'change' }, ({ payload }) => resolve(payload as Record<string, unknown>));
      channels.push({ client: guest as unknown as Client, channel });
    });
    await joined(channels[channels.length - 1]?.channel as RealtimeChannel);
    const arrived = (ms: number) => Promise.race([pinged.then(() => true), new Promise<boolean>((r) => setTimeout(() => r(false), ms))]);
    for (let attempt = 0; attempt < 3; attempt++) {
      await updateList(alex, listId, { name: `Weekend jobs ${attempt}` });
      if (await arrived(3000)) break;
    }
    const payload = await pinged;
    expect(payload.table).toBe('lists');
    expect(Object.keys(payload).sort()).toEqual(['id', 'table']);
  }, 20_000);

  it('FR-004, SC-001: switching to Only me stops the link', async () => {
    const link = await loadListShare(alex, listId);
    if (!link) throw new Error('No link');
    await updateList(alex, listId, { visibility: 'private' });
    expect(await loadListShare(alex, listId)).toBeNull();
    expect((await admin.rpc('shared_list', { p_token: link.token })).data).toBeNull();
    // Signed out, nobody reaches the functions directly.
    expect((await guest.rpc('shared_list', { p_token: link.token })).error).not.toBeNull();
  });
});
