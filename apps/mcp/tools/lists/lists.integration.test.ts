// Spec 111 against local Supabase, through a real OAuth connection (Claude's) and the MCP server
// over HTTP: every list tool, the permission off (SC-004), Only me lists, Surprise mode (SC-002),
// the bulk limits, 20 gifts from 20 links (SC-001), a table and a checklist in a note (SC-003), and
// one activity entry per call with Undo and Restore (FR-008). Shop pages and the film database are
// faked (they're on the internet). Skipped locally when Supabase isn't running.
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createBriefList, createGift, loadBriefList, loadGifts, loadTitles, setAiPermission, type Db } from '@cocon/data';
import { ActivityEntry, createTracker, parseNotes, type TitleDetails } from '@cocon/schemas';
import { loadConfig } from '../../src/config.js';
import { createHttpServer } from '../../src/server.js';
import { adminClient, connectAssistant, localSupabase, signInPerson } from '../../test/local.js';
import { services } from './shared.js';

const local = localSupabase();
if (!local && process.env.CI) throw new Error('Local Supabase must be running in CI for the MCP integration test');
if (!local) console.warn('lists.integration.test.ts skipped: local Supabase is not running (pnpm dev starts it).');

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- tool results are checked field by field
type Result = Record<string, any>;

/** The smallest JPEG: what the fake shop serves as its photo. */
const JPEG = Uint8Array.from(Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=', 'base64'));

const film = (tmdb_id: number, title: string, year: number, kind: 'movie' | 'series' = 'movie'): TitleDetails => ({
  tmdb_id,
  kind,
  title,
  year,
  runtime_min: kind === 'movie' ? 120 : null,
  seasons: kind === 'series' ? 2 : null,
  genres: ['Drama'],
  top_cast: ['Ana Actor'],
  director: 'Dee Rector',
  overview: `About ${title}.`,
  poster_path: null,
  trailer_youtube_key: null,
});
const FILMS = [film(101, 'Dune', 2021), film(102, 'Dune', 1984), film(201, 'The Bear', 2022, 'series'), film(301, 'Paddington', 2014)];

describe.skipIf(!local)('list tools and permission against local Supabase', () => {
  const { url, anonKey, serviceKey } = local ?? { url: '', anonKey: '', serviceKey: '' };
  const admin = adminClient(url, serviceKey);
  const run = randomUUID().slice(0, 8);
  const userIds: string[] = [];
  const analytics = {
    forFeed: () => createTracker(null),
    forCaller: () => createTracker(null),
    captureError: () => undefined,
    shutdown: async () => undefined,
  };
  const server = createHttpServer(loadConfig({ SUPABASE_URL: url, SUPABASE_ANON_KEY: anonKey, APP_URL: 'http://localhost:8081' }), { analytics });
  let gabriel: Db;
  let eva: Db;
  let familyId: string;
  let gabrielsClaude: Client;
  const outputs: string[] = [];
  const previewed: string[] = [];
  const photographed: string[] = [];

  const person = (name: string) => signInPerson(admin, url, anonKey, `mcpl-${name}-${run}@example.com`, userIds);
  const call = async (name: string, args: Record<string, unknown> = {}): Promise<{ error: string | null; data: Result | null }> => {
    const result = await gabrielsClaude.callTool({ name, arguments: args });
    const text = (result.content as { type: string; text: string }[])[0]?.text ?? '';
    outputs.push(text);
    return { error: result.isError ? text : null, data: result.isError ? null : (JSON.parse(text) as Result) };
  };
  const entries = async (client: Db) => {
    const { data, error } = await client.rpc('activity_entries', { p_limit: 100 });
    if (error) throw error;
    return ActivityEntry.array().parse(data);
  };
  const allow = async (allowed: boolean) => {
    const { error } = await setAiPermission(gabriel, familyId, userIds[0] as string, 'lists', allowed);
    if (error) throw error;
  };

  beforeAll(async () => {
    gabriel = await person('gabriel');
    eva = await person('eva');
    const fam = await gabriel.rpc('create_family', { family_name: 'The Demanges', display_name: 'Gabriel' });
    if (fam.error) throw fam.error;
    familyId = fam.data as string;
    const invite = await gabriel.rpc('create_invite');
    if (invite.error) throw invite.error;
    const joined = await eva.rpc('accept_invite', { token: invite.data, display_name: 'Eva' });
    if (joined.error) throw joined.error;

    // The shop: every page has a name, a price in euros and a JPEG; /blocked refuses.
    services.preview = async (_ctx, page) => {
      previewed.push(page);
      if (page.includes('/blocked')) return { ok: false, reason: 'blocked' };
      if (page.includes('/refused')) return { ok: true, preview: { name: 'Oak side table', price_cents: null, currency: null, shop_name: 'shop.example', images: [] }, unread: 'blocked' };
      const n = /item-(\d+)/.exec(page)?.[1] ?? '0';
      return { ok: true, preview: { name: `Toy ${n}`, price_cents: 1000 + Number(n), currency: 'EUR', shop_name: 'Toy shop', images: [`https://shop.example/${n}.jpg`] } };
    };
    services.photo = async (_ctx, address) => {
      photographed.push(address);
      return address.includes('/webp') ? null : JPEG;
    };
    services.search = async (_ctx, query) => ({
      ok: true,
      result: { titles: FILMS.filter((f) => f.title.toLowerCase().includes(query.toLowerCase())).map((f) => ({ tmdb_id: f.tmdb_id, kind: f.kind, title: f.title, year: f.year, poster_path: null })), people: [] },
    });
    services.details = async (_ctx, t) => {
      const found = FILMS.find((f) => f.tmdb_id === t.tmdb_id && f.kind === t.kind);
      return found ? { ok: true, details: found } : { ok: false, reason: 'not_found' };
    };

    await new Promise<void>((resolve) => server.listen(0, resolve));
    const { token } = await connectAssistant(url, gabriel);
    gabrielsClaude = new Client({ name: 'test', version: '1' });
    await gabrielsClaude.connect(
      new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp`), { requestInit: { headers: { authorization: `Bearer ${token}` } } }),
    );
  });

  afterAll(async () => {
    await gabrielsClaude?.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    if (familyId) await admin.from('families').delete().eq('id', familyId);
    for (const id of userIds) await admin.auth.admin.deleteUser(id);
  });

  it('SC-004: with Lists off, every tool refuses and nothing is written', async () => {
    const list = await createBriefList(gabriel, familyId, { type: 'gift', name: 'Off test', visibility: 'family' });
    await allow(false);
    try {
      const refusal = 'This member hasn’t allowed AI to read or change lists. They can change it in Menu › AI assistants.';
      const calls: [string, Record<string, unknown>][] = [
        ['list_lists', {}],
        ['get_list', { list_id: list.id }],
        ['create_list', { name: 'Nope' }],
        ['update_list', { list_id: list.id, name: 'Nope' }],
        ['get_gifts', { list_id: list.id }],
        ['add_gifts', { list_id: list.id, gifts: [{ name: 'Nope' }] }],
        ['update_gift', { gift_id: randomUUID(), name: 'Nope' }],
        ['tag_gifts', { list_id: list.id, gifts: [{ gift_id: randomUUID(), tags: ['Nope'] }] }],
        ['remove_gift', { gift_id: randomUUID() }],
        ['get_titles', { list_id: list.id }],
        ['add_titles', { list_id: list.id, titles: [{ title: 'Dune' }] }],
        ['mark_watched', { title_id: randomUUID() }],
        ['remove_title', { title_id: randomUUID() }],
        ['add_recipes_to_list', { list_id: list.id, recipe_ids: [randomUUID()] }],
        ['remove_recipes_from_list', { list_id: list.id, recipe_ids: [randomUUID()] }],
        // Spec 114 (NC-41): only with a list.
        ['search_recipes', { list_id: list.id }],
      ];
      for (const [name, args] of calls) expect((await call(name, args)).error, name).toBe(refusal);
      expect((await loadBriefList(gabriel, list.id))?.name).toBe('Off test');
      expect(await loadGifts(gabriel, list.id)).toEqual([]);
      expect((await call('search_recipes')).error).toBeNull();
      // The database refuses too, whatever the server does: the assistant's token reads nothing.
    } finally {
      await allow(true);
    }
  });

  it('FR-003, FR-004, SC-003: a classic list is added, ticked and rewritten with a table, the same note as a Plan’s', async () => {
    const created = await call('create_list', { name: 'Packing for Lisbon', body: '- [ ] Passports\n- [ ] Sunscreen' });
    expect(created.error).toBeNull();
    const id = created.data?.id as string;
    expect(created.data).toMatchObject({ type: 'classic', visibility: 'family', link: `http://localhost:8081/lists/${id}` });
    expect(await loadBriefList(eva, id)).toMatchObject({ name: 'Packing for Lisbon', source: 'claude' });

    const ticked = await call('update_list', { list_id: 'packing for lisbon', append: ['Chargers'], tick: ['passports'] });
    expect(ticked.data).toMatchObject({ checklist: { items: 3, ticked: 1 } });
    expect((await loadBriefList(gabriel, id))?.body).toBe('- [x] Passports\n- [ ] Sunscreen\n- [ ] Chargers');
    expect((await call('update_list', { list_id: id, tick: ['Towels'] })).error).toBe('No checklist item “Towels” in this list. Read it with get_list and use an item’s text.');

    const note = '# Who brings what\n\n| Day | Who |\n|---|---|\n| Fri | Eva |\n\n- [ ] Tickets\n- [x] Hotel';
    expect((await call('update_list', { list_id: id, body: note })).error).toBeNull();
    const read = await call('get_list', { list_id: id });
    expect(read.data).toMatchObject({ body: note, checklist: { items: 2, ticked: 1 } });
    // The same Markdown in a Plan's notes reads the same way: one parser for both (spec 073).
    expect(parseNotes(read.data?.body as string)).toEqual(parseNotes(note));
    expect(parseNotes(note).map((b) => b.kind)).toEqual(['boldLine', 'table', 'check', 'check']);

    const listed = await call('list_lists', { query: 'tickets' });
    expect(listed.data?.lists).toEqual([expect.objectContaining({ id, summary: '1 of 2 ticked', pinned: false, matches: ['Tickets'] })]);
  });

  it('FR-002: another member’s Only me list is out of reach, the member’s own is there', async () => {
    const evas = await createBriefList(eva, familyId, { type: 'gift', name: 'For Gabriel', visibility: 'private' });
    expect((await call('get_gifts', { list_id: evas.id })).error).toBe('That list isn’t there any more. Use list_lists to find it.');
    expect((await call('add_gifts', { list_id: evas.id, gifts: [{ name: 'Watch' }] })).error).toBe('That list isn’t there any more. Use list_lists to find it.');
    expect(((await call('list_lists')).data?.lists as Result[]).some((l) => l.id === evas.id)).toBe(false);

    const mine = await call('create_list', { name: 'Gift ideas for Eva', type: 'gift', visibility: 'only_me' });
    expect(mine.data).toMatchObject({ visibility: 'only_me' });
    expect(((await call('list_lists', { type: 'gift' })).data?.lists as Result[]).find((l) => l.id === mine.data?.id)).toMatchObject({ summary: '0 ideas · only you' });
    await call('add_gifts', { list_id: mine.data?.id, gifts: [{ name: 'Scarf' }] });
    // Eva never reads what the assistant did on Gabriel's Only me list, not even in the activity.
    expect((await entries(eva)).some((e) => e.list_id === mine.data?.id)).toBe(false);
    expect((await entries(gabriel)).some((e) => e.list_id === mine.data?.id && e.kind === 'gifts_added')).toBe(true);
  });

  it('SC-001: 20 gifts from 20 links in one call, each with its photo, name and price; one activity entry, undone', async () => {
    const created = await call('create_list', { name: 'Mamie', type: 'gift', event_date: '2026-12-24' });
    const id = created.data?.id as string;
    const gifts = Array.from({ length: 20 }, (_, i) => ({ url: `https://shop.example/item-${i + 1}` }));
    const added = await call('add_gifts', { list_id: 'Mamie', gifts: [...gifts, { url: 'https://shop.example/blocked' }] });
    expect(added.error).toBeNull();
    expect(added.data?.added).toHaveLength(20);
    expect(added.data?.added[0]).toMatchObject({ name: 'Toy 1', price: 10.01, currency: 'EUR', has_photo: true });
    expect(added.data?.failed).toEqual([{ gift: 21, what: 'https://shop.example/blocked', reason: expect.stringContaining('couldn’t be read') }]);
    const stored = await loadGifts(eva, id);
    expect(stored).toHaveLength(20);
    expect(stored.every((g) => g.photo_path?.startsWith(`${familyId}/${id}/`) && g.source === 'claude' && g.shop_name === 'Toy shop')).toBe(true);

    const listed = await call('list_lists', { type: 'gift' });
    expect((listed.data?.lists as Result[]).find((l) => l.id === id)).toMatchObject({ summary: 'for 2026-12-24 · 20 ideas' });

    const entry = (await entries(gabriel)).find((e) => e.list_id === id && e.kind === 'gifts_added');
    expect(entry).toMatchObject({ source: 'claude', count: 20, list_name: 'Mamie', names: ['Toy 1', 'Toy 2', 'Toy 3'], can_undo: true });
    const undone = await gabriel.rpc('undo_ai_change', { p_key: entry?.key as string });
    expect(undone.error).toBeNull();
    expect(await loadGifts(gabriel, id)).toEqual([]);
  });

  it('FR-005: limits, the assistant’s fields over the page’s, a review note, removal and Restore', async () => {
    const created = await call('create_list', { name: 'Léo', type: 'gift' });
    const id = created.data?.id as string;
    const tooMany = await call('add_gifts', { list_id: id, gifts: Array.from({ length: 51 }, (_, i) => ({ name: `Gift ${i}` })) });
    expect(tooMany.error).toBe('gifts: Add up to 50 items at once; send the rest in another call.');
    expect((await call('add_gifts', { list_id: id, gifts: [{ note: 'no name' }] })).error).toBe('gifts › #1: Each item needs a url or a name.');

    const added = await call('add_gifts', { list_id: id, gifts: [{ url: 'https://shop.example/item-7', name: 'Bike helmet', price: 39.9, currency: 'EUR', most_wanted: true }] });
    expect(added.data?.added).toEqual([expect.objectContaining({ name: 'Bike helmet', price: 39.9, currency: 'EUR' })]);
    const read = await call('get_gifts', { list_id: id });
    const gift = read.data?.gifts[0] as Result;
    expect(gift).toMatchObject({ name: 'Bike helmet', url: 'https://shop.example/item-7', shop: 'Toy shop', most_wanted: true, tags: [], added_by: 'Gabriel via Claude' });

    const rated = await call('update_gift', { gift_id: gift.id, note: 'From Claude: 4.6/5 from 1,200 reviews.' });
    expect(rated.data).toMatchObject({ changed: ['note'] });
    expect((await loadGifts(eva, id))[0]?.note).toBe('From Claude: 4.6/5 from 1,200 reviews.');

    const removed = await call('remove_gift', { gift_id: gift.id });
    expect(removed.data).toMatchObject({ removed: 'Bike helmet' });
    expect(await loadGifts(gabriel, id)).toEqual([]);
    const removal = (await entries(gabriel)).find((e) => e.list_id === id && e.kind === 'gift_removed');
    expect(removal).toMatchObject({ can_restore: true, can_undo: false, names: ['Bike helmet'] });
    expect((await gabriel.rpc('undo_ai_change', { p_key: removal?.key as string })).error).toBeNull();
    expect((await loadGifts(gabriel, id)).map((g) => g.name)).toEqual(['Bike helmet']);
  });

  it('spec 113: a wish list is a plain list unless gift list mode is on; a date turns it on', async () => {
    const home = await call('create_list', { name: 'Living room', type: 'gift' });
    expect(home.data).toMatchObject({ gift_mode: false });
    await call('add_gifts', { list_id: home.data?.id, gifts: [{ name: 'Lamp' }] });
    const plain = await call('get_gifts', { list_id: home.data?.id });
    expect(plain.data?.list).toMatchObject({ gift_mode: false, event_date: null });
    expect(plain.data?.gifts[0]).not.toHaveProperty('status');
    expect(plain.data?.gifts[0]).not.toHaveProperty('chip_in');

    const birthday = await call('create_list', { name: 'Birthday', type: 'gift', event_date: '2027-03-01' });
    expect(birthday.data).toMatchObject({ gift_mode: true, event_date: '2027-03-01' });
    await call('add_gifts', { list_id: birthday.data?.id, gifts: [{ name: 'Book' }] });
    expect((await call('get_gifts', { list_id: birthday.data?.id })).data).toMatchObject({ list: { gift_mode: true, event_date: '2027-03-01' }, gifts: [{ status: 'needed' }] });

    expect((await call('create_list', { name: 'Note', gift_mode: true })).error).toMatch(/^Only a wish list has a gift list mode/);
    expect((await call('create_list', { name: 'Odd', type: 'gift', gift_mode: false, event_date: '2027-03-01' })).error).toMatch(/^Only a list in gift list mode has a date/);
  });

  it('spec 113: tags added with items, reused as the list writes them, changed many at once, and undone', async () => {
    const created = await call('create_list', { name: 'Meubles', type: 'gift' });
    const id = created.data?.id as string;
    const added = await call('add_gifts', { list_id: id, gifts: [{ name: 'Canapé', tags: ['Salon'] }, { name: 'Lampe', tags: ['salon', 'Luminaires'] }, { name: 'Lit' }] });
    expect(added.data?.added.map((g: Result) => g.tags)).toEqual([['Salon'], ['Salon', 'Luminaires'], []]);
    expect([...(added.data?.list.tags as string[])].sort()).toEqual(['Luminaires', 'Salon']);

    // A shop that refuses: the name from its address, and the reply says to check it.
    const refused = await call('add_gifts', { list_id: created.data?.id, gifts: [{ url: 'https://shop.example/refused/oak-side-table' }] });
    expect(refused.data?.added[0]).toMatchObject({ name: 'Oak side table', has_photo: false, check: expect.stringContaining('read from the link') });
    await call('remove_gift', { gift_id: refused.data?.added[0].id });

    // A later call reuses the list's own tag too, and can make a new one.
    const later = await call('add_gifts', { list_id: id, gifts: [{ name: 'Tapis', tags: ['SALON', 'Textile'] }] });
    expect(later.data?.added[0].tags).toEqual(['Salon', 'Textile']);
    const filtered = await call('get_gifts', { list_id: id, tag: 'salon' });
    expect((filtered.data?.gifts as Result[]).map((g) => g.name).sort()).toEqual(['Canapé', 'Lampe', 'Tapis']);

    const by = new Map((await loadGifts(gabriel, id)).map((g) => [g.name, g.id]));
    const stranger = randomUUID();
    const tagged = await call('tag_gifts', { list_id: id, gifts: [{ gift_id: by.get('Lit'), tags: ['Chambre'] }, { gift_id: by.get('Lampe'), tags: ['chambre'] }, { gift_id: stranger, tags: ['x'] }] });
    expect(tagged.error).toBeNull();
    expect(tagged.data).toMatchObject({ tagged: 2, untagged: 0, not_on_this_list: [stranger] });
    expect(tagged.data?.tags).toContainEqual({ tag: 'Chambre', items: 2 });
    expect((await loadGifts(eva, id)).find((g) => g.name === 'Lampe')?.tags).toEqual(['Chambre']);

    const entry = (await entries(gabriel)).find((e) => e.list_id === id && e.kind === 'list_edited');
    expect(entry).toMatchObject({ source: 'claude', can_undo: true });
    expect((await gabriel.rpc('undo_ai_change', { p_key: entry?.key as string })).error).toBeNull();
    const after = await loadGifts(gabriel, id);
    expect(after.find((g) => g.name === 'Lampe')?.tags).toEqual(['Salon', 'Luminaires']);
    expect(after.find((g) => g.name === 'Lit')?.tags).toEqual([]);

    const changed = await call('update_gift', { gift_id: by.get('Lit'), tags: ['LUMINAIRES'] });
    expect(changed.error).toBeNull();
    expect((await loadGifts(gabriel, id)).find((g) => g.name === 'Lit')?.tags).toEqual(['Luminaires']);
    // Someone else's list is out of reach.
    const evas = await createBriefList(eva, familyId, { type: 'gift', name: 'Secret', visibility: 'private' });
    expect((await call('tag_gifts', { list_id: evas.id, gifts: [{ gift_id: stranger, tags: [] }] })).error).toBe('That list isn’t there any more. Use list_lists to find it.');
  });

  it('spec 113 FR-008: image_url gives an item its picture, over the page’s or where the shop refuses; replaced, then undone', async () => {
    const created = await call('create_list', { name: 'Pictures', type: 'gift' });
    const id = created.data?.id as string;
    photographed.length = 0;
    const added = await call('add_gifts', {
      list_id: id,
      gifts: [
        { url: 'https://shop.example/blocked', name: 'Sofa', image_url: 'https://cdn.example/sofa.jpg' },
        { url: 'https://shop.example/item-3', image_url: 'https://cdn.example/three.jpg' },
        { url: 'https://shop.example/item-4', image_url: 'https://cdn.example/webp' },
        { name: 'Rug', image_url: 'http://cdn.example/rug.jpg' },
      ],
    });
    expect(added.error).toBeNull();
    expect(added.data?.added.map((g: Result) => g.has_photo)).toEqual([true, true, true, false]);
    expect(added.data?.added[0]).not.toHaveProperty('check');
    expect(added.data?.added[2].check).toMatch(/image_url couldn’t be used.*It has the shop page’s photo for now\.$/);
    expect(added.data?.added[3].check).toMatch(/image_url couldn’t be used/);
    // The page's photo is only read when image_url gave nothing; an http address is never asked for.
    expect([...photographed].sort()).toEqual(['https://cdn.example/sofa.jpg', 'https://cdn.example/three.jpg', 'https://cdn.example/webp', 'https://shop.example/4.jpg']);

    const sofa = (await loadGifts(gabriel, id)).find((g) => g.name === 'Sofa');
    const refused = await call('update_gift', { gift_id: sofa?.id, name: 'Couch', image_url: 'https://cdn.example/webp' });
    expect(refused.error).toContain('Nothing was changed.');
    expect((await loadGifts(gabriel, id)).find((g) => g.id === sofa?.id)).toMatchObject({ name: 'Sofa', photo_path: sofa?.photo_path });

    const changed = await call('update_gift', { gift_id: sofa?.id, image_url: 'https://cdn.example/sofa-2.jpg' });
    expect(changed.data).toMatchObject({ changed: ['image_url'] });
    const replaced = (await loadGifts(eva, id)).find((g) => g.id === sofa?.id)?.photo_path;
    expect(replaced).toMatch(new RegExp(`^${familyId}/${id}/`));
    expect(replaced).not.toBe(sofa?.photo_path);
    const entry = (await entries(gabriel)).find((e) => e.list_id === id && e.kind !== 'gifts_added');
    expect(entry).toMatchObject({ source: 'claude', can_undo: true });
    expect((await gabriel.rpc('undo_ai_change', { p_key: entry?.key as string })).error).toBeNull();
    expect((await loadGifts(gabriel, id)).find((g) => g.id === sofa?.id)?.photo_path).toBe(sofa?.photo_path);
    // The photo it went back to is still stored.
    expect((await gabriel.storage.from('gift-photos').download(sofa?.photo_path as string)).error).toBeNull();
  });

  it('SC-002: with Surprise mode on, no tool says who took or chipped in', async () => {
    const list = await createBriefList(gabriel, familyId, { type: 'gift', name: 'Surprise', visibility: 'family' });
    const taken = await createGift(gabriel, familyId, list.id, { name: 'Teapot', price_cents: 5000, currency: 'EUR', shop_url: null, shop_name: null, photo_path: null, note: '', most_wanted: false, chip_in: true, tags: [] });
    const shared = await createGift(gabriel, familyId, list.id, { name: 'Kettle', price_cents: 8000, currency: 'EUR', shop_url: null, shop_name: null, photo_path: null, note: '', most_wanted: false, chip_in: true, tags: [] });
    const guest = { family_id: familyId, list_id: list.id, guest_key: randomUUID(), guest_name: 'Mamie Claire', guest_contact: 'claire@example.com', message: 'Joyeux Noël Claire' };
    const claim = await admin.from('gift_claims').insert({ ...guest, gift_id: taken.id, status: 'ordered', tracking: 'TRACK-CLAIRE-1' });
    expect(claim.error).toBeNull();
    const chip = await admin.from('gift_chip_ins').insert({ ...guest, gift_id: shared.id, amount_cents: 2500, currency: 'EUR', way_app: 'paypal' });
    expect(chip.error).toBeNull();

    outputs.length = 0;
    const read = await call('get_gifts', { list_id: list.id });
    expect(read.data?.gifts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'Teapot', status: 'taken' }),
        expect.objectContaining({ name: 'Kettle', status: 'chipped_in', chipped_in_so_far: 25 }),
      ]),
    );
    await call('list_lists', { query: 'Teapot' });
    await call('get_list', { list_id: list.id });
    await call('update_gift', { gift_id: shared.id, most_wanted: true });
    await call('add_gifts', { list_id: list.id, gifts: [{ name: 'Mug' }] });
    const mug = (await loadGifts(gabriel, list.id)).find((g) => g.name === 'Mug');
    await call('remove_gift', { gift_id: mug?.id as string });
    await call('get_titles', { list_id: list.id });
    expect(outputs.length).toBeGreaterThanOrEqual(7);
    // Surprise is on (the default: no setting); names, contacts, messages, tracking and payment ways stay out.
    for (const text of outputs) expect(text).not.toMatch(/Claire|claire@|Joyeux|TRACK-CLAIRE|paypal/i);
    // The tables behind it aren't the assistant's to read at all.
    const { token } = await connectAssistant(url, gabriel);
    const direct = await fetch(`${url}/rest/v1/gift_claims?select=guest_name`, { headers: { apikey: anonKey, authorization: `Bearer ${token}` } });
    expect(direct.ok ? await direct.json() : []).toEqual([]);
    const settings = await fetch(`${url}/rest/v1/lists?select=settings&id=eq.${list.id}`, { headers: { apikey: anonKey, authorization: `Bearer ${token}` } });
    expect(settings.ok).toBe(false);
  });

  it('FR-006: titles by name (ambiguous ones to pick from), watches, removal; one entry each', async () => {
    const created = await call('create_list', { name: 'Movie night', type: 'movie' });
    const id = created.data?.id as string;
    const added = await call('add_titles', { list_id: id, titles: [{ title: 'Dune' }, { title: 'The Bear', kind: 'series' }, { tmdb_id: 301, kind: 'movie' }, { title: 'Nope Movie' }] });
    expect(added.data?.added.map((t: Result) => t.title)).toEqual(['The Bear', 'Paddington']);
    expect(added.data?.ambiguous).toEqual([{ title: 1, what: 'Dune', candidates: [expect.objectContaining({ tmdb_id: 101, year: 2021 }), expect.objectContaining({ tmdb_id: 102, year: 1984 })] }]);
    expect(added.data?.failed).toEqual([{ title: 4, what: 'Nope Movie', reason: 'Nothing called “Nope Movie” in the film database. Check the title or year.' }]);
    const again = await call('add_titles', { list_id: id, titles: [{ title: 'Dune', year: 2021 }, { tmdb_id: 301, kind: 'movie' }] });
    expect(again.data).toMatchObject({ added: [expect.objectContaining({ title: 'Dune', year: 2021 })], skipped: [{ title: 'movie 301', reason: 'Already on the list.' }] });
    expect((await call('add_titles', { list_id: id, titles: Array.from({ length: 51 }, () => ({ title: 'Dune' })) })).error).toBe('titles: Add up to 50 titles at once; send the rest in another call.');

    const titles = await loadTitles(gabriel, id);
    const bear = titles.find((t) => t.title === 'The Bear');
    expect(bear).toMatchObject({ source: 'claude', seasons: 2 });
    const watched = await call('mark_watched', { title_id: bear?.id, who: ['Eva'] });
    expect(watched.data).toMatchObject({ title: 'The Bear', result: 'Logged.' });
    const read = await call('get_titles', { list_id: id });
    const shown = (read.data?.titles as Result[]).find((t) => t.id === bear?.id);
    expect(shown).toMatchObject({ kind: 'series', created_by: 'Dee Rector', added_by: 'Gabriel via Claude', watched: [{ date: read.data?.today, who: ['Eva'] }] });

    const watch = (await entries(gabriel)).find((e) => e.kind === 'title_watched');
    expect(watch).toMatchObject({ names: ['The Bear'], can_undo: true });
    // Undo takes the watch away for good (a watch has no Recently deleted, spec 109).
    expect((await gabriel.rpc('undo_ai_change', { p_key: watch?.key as string })).error).toBeNull();
    expect((await gabriel.from('title_watches').select('id').eq('tmdb_id', 201)).data).toEqual([]);

    const removed = await call('remove_title', { title_id: bear?.id });
    expect(removed.data).toMatchObject({ removed: 'The Bear' });
    const removal = (await entries(gabriel)).find((e) => e.list_id === id && e.kind === 'title_removed');
    expect(removal).toMatchObject({ can_restore: true, list_name: 'Movie night' });
    expect((await gabriel.rpc('undo_ai_change', { p_key: removal?.key as string })).error).toBeNull();
    expect((await loadTitles(gabriel, id)).some((t) => t.title === 'The Bear')).toBe(true);
    expect((await call('get_gifts', { list_id: id })).error).toBe('“Movie night” is a movies & series list, not a wish list. Use get_titles, add_titles, mark_watched and remove_title for it.');
  });

  it('spec 114: a recipe list is made, read, filled, emptied and undone; a new recipe joins it by itself', async () => {
    const recipe = async (client: Db, name: string) => {
      const { data, error } = await client.from('recipes').insert({ family_id: familyId, name, serves: 4 }).select('id').single();
      if (error) throw error;
      return data.id;
    };
    const [quiche, soup, tart] = [await recipe(gabriel, 'Quiche'), await recipe(eva, 'Soup'), await recipe(gabriel, 'Tart')];
    const stranger = randomUUID();

    expect((await call('create_list', { name: 'Dinners', type: 'recipe', visibility: 'only_me' })).error).toBe('A recipe list is always for the whole family. Leave visibility out.');
    expect((await call('create_list', { name: 'Dinners', auto_add: true })).error).toMatch(/^Only a recipe list has recipe_ids/);
    const created = await call('create_list', { name: 'Dinners', type: 'recipe', recipe_ids: [quiche, stranger] });
    expect(created.data).toMatchObject({ type: 'recipe', recipes: 1, auto_add: false, visibility: 'family', not_found: [stranger] });
    const id = created.data?.id as string;

    const added = await call('add_recipes_to_list', { list_id: 'dinners', recipe_ids: [quiche, soup, tart, stranger] });
    expect(added.data).toMatchObject({ already_in_the_list: [{ name: 'Quiche' }], not_found: [stranger] });
    expect((added.data?.added as Result[]).map((r) => r.name).sort()).toEqual(['Soup', 'Tart']);
    const entry = (await entries(gabriel)).find((e) => e.list_id === id && e.kind === 'list_recipes_added');
    expect(entry).toMatchObject({ source: 'claude', can_undo: true, list_name: 'Dinners' });

    const read = await call('get_list', { list_id: id });
    expect(read.data).toMatchObject({ type: 'recipe', count: 3, auto_add: false });
    expect((await call('list_lists', { type: 'recipe', query: 'soup' })).data?.lists).toEqual([expect.objectContaining({ id, summary: '3 recipes', matches: ['Soup'] })]);
    const inside = await call('search_recipes', { list_id: id, query: 'quiche' });
    expect((inside.data?.recipes as Result[]).map((r) => r.name)).toEqual(['Quiche']);

    expect((await gabriel.rpc('undo_ai_change', { p_key: entry?.key as string })).error).toBeNull();
    expect((await call('get_list', { list_id: id })).data?.recipes).toEqual([expect.objectContaining({ name: 'Quiche' })]);

    const removed = await call('remove_recipes_from_list', { list_id: id, recipe_ids: [quiche, soup] });
    expect(removed.data).toMatchObject({ removed: [{ name: 'Quiche' }], not_in_the_list: [{ name: 'Soup' }] });
    // The recipe itself stays.
    expect((await gabriel.from('recipes').select('deleted_at').eq('id', quiche).single()).data?.deleted_at).toBeNull();
    expect((await call('add_recipes_to_list', { list_id: id, recipe_ids: Array.from({ length: 51 }, () => randomUUID()) })).error).toBe('recipe_ids: Send up to 50 recipes at once; send the rest in another call.');

    const everything = await call('create_list', { name: 'Our cookbook', type: 'recipe', auto_add: true });
    await recipe(eva, 'Pancakes');
    expect((await call('get_list', { list_id: everything.data?.id })).data?.recipes).toEqual([expect.objectContaining({ name: 'Pancakes' })]);
    expect((await call('update_list', { list_id: id, append: ['x'] })).error).toBe('“Dinners” is a recipe list: only classic lists have a note. Use get_list, add_recipes_to_list and remove_recipes_from_list for it.');
  });

  it('spec 115: followed lists and recipes say whose they are, and are read, not changed', async () => {
    const maker = await person('maker');
    const theirs = (await maker.rpc('create_family', { family_name: 'Secret surname', display_name: 'Mia' })).data as string;
    try {
      const rows = ['Leek tart', 'Pea soup', 'Plum pie'].map((name) => ({ id: randomUUID(), family_id: theirs, name, serves: 4 }));
      expect((await maker.from('recipes').insert(rows)).error).toBeNull();
      const dinners = await maker.rpc('create_recipe_list', { p_name: 'Cosy dinners', p_recipes: rows.map((r) => r.id), p_auto_add: false });
      const wish = await maker.from('lists').insert({ family_id: theirs, type: 'gift', name: 'Baby things', settings: { gift_mode: false } }).select('id').single();
      const wishId = wish.data?.id as string;
      expect((await maker.from('gifts').insert(['Cot', 'Lamp', 'Rug'].map((name) => ({ family_id: theirs, list_id: wishId, name })))).error).toBeNull();
      const refs = [dinners.data as string, wishId];
      expect((await admin.from('lists').update({ public: true, public_name: 'Les Martin', public_at: new Date().toISOString() }).in('id', refs)).error).toBeNull();
      for (const ref of refs) {
        const { error } = await admin.rpc('save_source_list', { p_user: userIds[0] as string, p_mode: 'follow', p_source: 'cocon', p_ref: ref, p_language: 'en' });
        expect(error).toBeNull();
      }

      const all = (await call('list_lists')).data?.lists as Result[];
      const followedDinners = all.find((l) => l.name === 'Cosy dinners') as Result;
      expect(followedDinners).toMatchObject({ followed_from: 'Les Martin', summary: '3 recipes' });
      const read = (await call('get_list', { list_id: followedDinners.id })).data as Result;
      expect(read).toMatchObject({ followed_from: 'Les Martin', count: 3 });
      expect(read.recipes[0]).toMatchObject({ from: 'Les Martin' });
      expect(read).not.toHaveProperty('edited');
      const gifts = (await call('get_gifts', { list_id: 'Baby things' })).data as Result;
      expect(gifts.list).toMatchObject({ followed_from: 'Les Martin' });
      expect(gifts.gifts[0]).not.toHaveProperty('added_by');

      const leek = ((await call('search_recipes', { query: 'leek tart' })).data?.recipes as Result[])[0] as Result;
      expect(leek).toMatchObject({ name: 'Leek tart', from: 'Les Martin' });
      expect(leek).not.toHaveProperty('added_by');
      expect((await call('get_recipe', { id: leek.id })).data).toMatchObject({ from: 'Les Martin', note: expect.stringContaining('save it first') });
      for (const [tool, args] of [['update_recipe', { id: leek.id, name: 'Mine' }], ['delete_recipe', { id: leek.id }]] as const) {
        expect((await call(tool, args)).error).toMatch(/they save it first/);
      }
      const ours = await call('create_list', { name: 'Only our own', type: 'recipe', recipe_ids: [leek.id] });
      expect(ours.data).toMatchObject({ recipes: 0, save_first: [{ name: 'Leek tart', from: 'Les Martin' }] });
      const added = await call('add_recipes_to_list', { list_id: ours.data?.id, recipe_ids: [leek.id] });
      expect(added.data).toMatchObject({ added: [], save_first: [{ id: leek.id, name: 'Leek tart' }] });
      expect((await call('update_list', { list_id: followedDinners.id, name: 'Mine' })).error).toMatch(/^The family follows this list/);
      expect((await call('remove_recipes_from_list', { list_id: followedDinners.id, recipe_ids: [leek.id] })).error).toMatch(/^The family follows this list/);
      expect((await call('add_gifts', { list_id: gifts.list.id, gifts: [{ name: 'Nope' }] })).error).toMatch(/^The family follows this list/);
      // The list ends by itself: the recipe is the family's, and still says where it comes from.
      expect((await admin.from('lists').update({ public: false }).eq('id', refs[0] as string)).error).toBeNull();
      const kept = (await call('get_recipe', { id: leek.id })).data;
      expect(kept).toMatchObject({ originally_from: 'another family' });
      expect(kept).not.toHaveProperty('added_by');
      expect((await call('update_recipe', { id: leek.id, serves: 6 })).error).toBeNull();
      expect(outputs.join('')).not.toMatch(new RegExp(`Secret surname|${theirs}`));
    } finally {
      await admin.from('families').delete().eq('id', theirs);
    }
  });

  it('FR-008: an edit is undone back to the note it replaced', async () => {
    const created = await call('create_list', { name: 'Chores', body: '- [ ] Bins' });
    const id = created.data?.id as string;
    await call('update_list', { list_id: id, name: 'House chores', append: ['Plants'] });
    const entry = (await entries(gabriel)).find((e) => e.list_id === id && e.kind === 'list_edited');
    expect(entry).toMatchObject({ list_name: 'House chores', can_undo: true });
    expect((await gabriel.rpc('undo_ai_change', { p_key: entry?.key as string })).error).toBeNull();
    expect(await loadBriefList(gabriel, id)).toMatchObject({ name: 'Chores', body: '- [ ] Bins' });
    expect(previewed.length).toBeGreaterThan(0);
  });
});
