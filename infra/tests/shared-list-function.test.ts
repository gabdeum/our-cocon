import { describe, expect, it, vi } from 'vitest';
import { CHIP_IN_APPS, chipInEffective, GiftDelivery, GiftGuestWrite, giftCase, giftListSettings, shopUrl } from '../../packages/schemas/gifts';
import { appendToChecklist, LIST_BODY_MAX } from '../../packages/schemas/lists';
import { SHARED_SAVE_BYTES, SHARED_WRITE_BYTES, SharedListEdit, SharedTitleSearch } from '../../packages/schemas/shared-edit';
import { TitleDetails } from '../../packages/schemas/movies';
import { handle, type Deps, type GiftRules } from '../../supabase/functions/shared-list/handler';

// Spec 106: the list share endpoint (supabase/functions/shared-list), with a fake database.
const token = 'a'.repeat(43);
const guest = '11111111-1111-4111-8111-111111111111';
const version = '0123456789abcdef0123456789abcdef';
const list = { type: 'classic', name: 'Weekend jobs', shared_by: ['Gabriel', 'Eva'], can_edit: true, access: 'tick', duration: 'none', expires_at: null, body: '- [ ] Gutters', version };

type Answer = Awaited<ReturnType<Deps['rpc']>>;
const rules: GiftRules = {
  giftListSettings,
  chipInEffective,
  shopUrl,
  giftCase,
  delivery: (raw) => {
    const r = GiftDelivery.safeParse(raw);
    return r.success ? r.data : null;
  },
  write: (raw) => {
    const r = GiftGuestWrite.safeParse(raw);
    return r.success ? r.data : null;
  },
  kind: (app) => CHIP_IN_APPS[app].kind,
};

function deps(answers: Record<string, Answer> = {}, base: unknown = list): Deps & { rpc: ReturnType<typeof vi.fn>; track: ReturnType<typeof vi.fn>; trackGift: ReturnType<typeof vi.fn>; signPhotos: ReturnType<typeof vi.fn>; signRecipePhotos: ReturnType<typeof vi.fn>; sealPhoto: ReturnType<typeof vi.fn>; trackEdit: ReturnType<typeof vi.fn> } {
  return {
    rpc: vi.fn(async (fn: string) => answers[fn] ?? (fn === 'shared_list' ? { data: base } : { data: null })),
    track: vi.fn(async () => undefined),
    trackGift: vi.fn(async () => undefined),
    signPhotos: vi.fn(async (paths: string[]) => Object.fromEntries(paths.map((p) => [p, `/storage/v1/object/sign/gift-photos/${p}?token=t`]))),
    signRecipePhotos: vi.fn(async (paths: string[]) => Object.fromEntries(paths.map((p) => [p, `/storage/v1/object/sign/recipe-photos/${p}?token=t`]))),
    sealPhoto: vi.fn(async (bucket: string) => `/functions/v1/list-sources?photo=${bucket}`),
    gifts: rules,
    trackEdit: vi.fn(async () => undefined),
    film: {
      key: 'k',
      checkDetails: (value) => TitleDetails.safeParse(value).data ?? null,
      cacheGet: async () => null,
      cachePut: async () => undefined,
      fetch: vi.fn(async () => new Response('{}', { status: 404 })),
    },
    edits: {
      edit: (raw) => SharedListEdit.safeParse(raw).data ?? null,
      search: (raw) => SharedTitleSearch.safeParse(raw).data ?? null,
      append: appendToChecklist,
      bodyMax: LIST_BODY_MAX,
      bytes: SHARED_WRITE_BYTES,
      saveBytes: SHARED_SAVE_BYTES,
    },
  };
}

const get = (query: string) => new Request(`http://kong:8000/functions/v1/shared-list${query}`);
const post = (body: unknown) =>
  new Request('http://kong:8000/functions/v1/shared-list', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) });
const tick = { token, op: 'tick', line: 0, checked: true, version };

describe('shared-list endpoint', () => {
  it('reads the list through the database (FR-005)', async () => {
    const d = deps();
    const res = await handle(get(`?token=${token}`), d);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(list);
    expect(d.rpc).toHaveBeenCalledWith('shared_list', { p_token: token });
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('x-robots-tag')).toBe('noindex');
  });

  it('passes on only what the database returns: no ids, no emails (SC-002)', async () => {
    const body = JSON.stringify(await (await handle(get(`?token=${token}&guest=${guest}`), deps())).json());
    expect(body).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/);
    expect(body).not.toContain('@');
  });

  it('answers "not shared" for a stopped, ended or Only me link, or a guess (SC-001)', async () => {
    for (const query of [`?token=${token}`, '?token=short', '']) {
      const res = await handle(get(query), deps({ shared_list: { data: null } }));
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual({ status: 'not_shared' });
    }
  });

  it('counts a guest once and sends list_shared_opened then (FR-003)', async () => {
    const first = deps({ shared_list_opened: { data: { type: 'classic', first: true } } });
    await handle(get(`?token=${token}&guest=${guest}`), first);
    expect(first.rpc).toHaveBeenCalledWith('shared_list_opened', { p_token: token, p_guest: guest });
    expect(first.track).toHaveBeenCalledWith('list_shared_opened', { type: 'classic' });
    const again = deps({ shared_list_opened: { data: { type: 'classic', first: false } } });
    await handle(get(`?token=${token}&guest=${guest}`), again);
    expect(again.track).not.toHaveBeenCalled();
  });

  it('never counts a malformed guest id, and a failed count still opens the list', async () => {
    const d = deps();
    await handle(get(`?token=${token}&guest=1.2.3.4`), d);
    expect(d.rpc).not.toHaveBeenCalledWith('shared_list_opened', expect.anything());
    const failing = deps();
    failing.track.mockRejectedValue(new Error('down'));
    failing.rpc.mockImplementation(async (fn: string) => (fn === 'shared_list' ? { data: list } : { data: { type: 'classic', first: true } }));
    expect((await handle(get(`?token=${token}&guest=${guest}`), failing)).status).toBe(200);
  });

  it('does not ask the database about a malformed token', async () => {
    const d = deps();
    await handle(get('?token=../../etc'), d);
    await handle(post({ ...tick, token: '../../etc' }), d);
    expect(d.rpc).not.toHaveBeenCalled();
  });

  it('sends a tick to the database, which checks the link again (FR-007)', async () => {
    const d = deps({ shared_list_tick: { data: 'ok' } });
    const res = await handle(post(tick), d);
    expect(d.rpc).toHaveBeenCalledWith('shared_list_tick', { p_token: token, p_line: 0, p_checked: true, p_version: version });
    expect(await res.json()).toEqual({ status: 'ok' });
    expect(await (await handle(post(tick), deps({ shared_list_tick: { data: 'moved' } }))).json()).toEqual({ status: 'moved' });
    expect((await handle(post(tick), deps({ shared_list_tick: { data: 'invalid' } }))).status).toBe(400);
  });

  it('says why a write is refused: view only, no longer shared, too many (FR-010)', async () => {
    expect((await handle(post(tick), deps({ shared_list_tick: { refused: 'read_only' } }))).status).toBe(403);
    expect((await handle(post(tick), deps({ shared_list_tick: { refused: 'not_shared' } }))).status).toBe(404);
    expect((await handle(post(tick), deps({ shared_list_tick: { refused: 'too_many' } }))).status).toBe(429);
  });

  it('refuses anything else before the database sees it', async () => {
    const d = deps();
    for (const body of [
      'not json',
      { ...tick, op: 'set_body', body: 'anything' },
      { ...tick, line: -1 },
      { ...tick, line: 1.5 },
      { ...tick, line: 20001 },
      { ...tick, checked: 'yes' },
      { ...tick, version: 'x' },
      { ...tick, version: undefined },
    ]) {
      expect((await handle(post(body), d)).status).toBe(400);
    }
    expect(d.rpc).not.toHaveBeenCalled();
    expect((await handle(new Request('http://kong:8000/functions/v1/shared-list', { method: 'DELETE' }), d)).status).toBe(405);
  });

  it('answers a failure without saying what failed', async () => {
    const d = deps();
    d.rpc.mockRejectedValue(new Error('connection refused at 10.0.0.3'));
    const res = await handle(get(`?token=${token}`), d);
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ status: 'error' });
  });
});

// Spec 108: a gift list's page and its guests' writes.
describe('shared-list endpoint, gift lists', () => {
  const family = '22222222-2222-4222-8222-222222222222';
  const listId = '33333333-3333-4333-8333-333333333333';
  const bike = '44444444-4444-4444-8444-444444444444';
  const swim = '55555555-5555-4555-8555-555555555555';
  const books = '66666666-6666-4666-8666-666666666666';
  const way = { id: '77777777-7777-4777-8777-777777777777', app: 'venmo', value: 'gabriel-and-eva' };
  const gift = (over: Record<string, unknown>) => ({
    id: bike, name: 'Wooden balance bike', price_cents: 12900, currency: 'USD', shop_url: 'https://lepetitatelier.com/bike', shop_name: 'lepetitatelier.com',
    photo_path: null, note: '', most_wanted: false, chip_in: true, position: 0, taken: false, taken_by: null, mine: null, raised_cents: 0, chip_in_count: 0, ...over,
  });
  const giftList = (over: Record<string, unknown> = {}) => ({
    type: 'gift', name: 'James’s 1st birthday', shared_by: ['Gabriel', 'Eva'], can_edit: true, duration: 'none', expires_at: null,
    settings: { event_date: '2027-01-10', layout: 'boxes', surprise: true, chip_in: true, ways: [way, { id: '88888888-8888-4888-8888-888888888888', app: 'other', value: 'javascript:alert(1)' }] },
    delivery: null, photo_prefix: `${family}/${listId}/`, expired: 0,
    gifts: [
      gift({ photo_path: `${family}/${listId}/99999999-9999-4999-8999-999999999999.jpg` }),
      gift({ id: swim, name: 'Swimming lessons', price_cents: 18000, shop_url: null, shop_name: null, raised_cents: 4500, chip_in_count: 2 }),
      gift({ id: books, name: 'Board books', chip_in: false, shop_url: 'http://bookshop.org/x', taken: true, taken_by: null }),
    ],
    ...over,
  });
  const write = (body: Record<string, unknown>) => post({ token, guest, ...body });
  type GiftPage = { ways: unknown[]; event_date: string | null; gifts: { case: number; shop_url: string | null; photo?: string }[] };

  it('works out each gift’s case and keeps only ways and links that check out (FR-003, L239)', async () => {
    const d = deps({}, giftList());
    const page = (await (await handle(get(`?token=${token}&guest=${guest}`), d)).json()) as GiftPage;
    expect(d.rpc).toHaveBeenCalledWith('shared_list', { p_token: token, p_guest: guest });
    expect(page.ways).toEqual([way]);
    expect(page.gifts.map((g: { case: number }) => g.case)).toEqual([2, 3, 4]);
    // The http link isn't a link a guest is sent to.
    expect(page.gifts[2]?.shop_url).toBeNull();
    expect(page.gifts[0]?.photo).toMatch(/^\/storage\/v1\/object\/sign\//);
    expect(JSON.stringify(page)).not.toContain('photo_path');
    expect(JSON.stringify(page)).not.toContain(family.slice(0, 8) + '"');
    expect(page.event_date).toBe('2027-01-10');
  });

  it('offers no ways and no chipping in when it’s off', async () => {
    const off = giftList({ settings: { chip_in: false, ways: [way] } });
    const page = (await (await handle(get(`?token=${token}`), deps({}, off))).json()) as GiftPage;
    expect(page.ways).toEqual([]);
    expect(page.gifts.map((g: { case: number }) => g.case)).toEqual([1, 4, 4]);
  });

  it('spec 113: gives each item’s tags, and out of gift list mode refuses every write', async () => {
    const plain = giftList({ can_edit: false, settings: { gift_mode: false, layout: 'list' }, gifts: [gift({ tags: ['Salon'] })] });
    const d = deps({}, plain);
    const page = (await (await handle(get(`?token=${token}`), d)).json()) as { gift_mode: boolean; can_edit: boolean; ways: unknown[]; gifts: { tags: string[] }[] };
    expect(page).toMatchObject({ gift_mode: false, can_edit: false, ways: [], gifts: [{ tags: ['Salon'] }] });
    const res = await handle(write({ op: 'claim', gift: bike }), d);
    expect(res.status).toBe(403);
    expect(d.rpc).not.toHaveBeenCalledWith('gift_claim', expect.anything());
  });

  it('counts holds that ran out once each (SC-002)', async () => {
    const d = deps({}, giftList({ expired: 2 }));
    await handle(get(`?token=${token}`), d);
    expect(d.trackGift).toHaveBeenCalledTimes(2);
    expect(d.trackGift).toHaveBeenCalledWith({ event: 'gift_claim_released', properties: { reason: 'expired' } });
  });

  it('holds a gift with a shop for an hour, and marks one with no shop at once (FR-003)', async () => {
    const d = deps({ gift_claim: { data: { status: 'held', held_until: '2027-01-01T10:00:00Z', new: true, delivery: { address: '12 rue des Lilas' } } } }, giftList());
    const res = await handle(write({ op: 'claim', gift: bike }), d);
    expect(d.rpc).toHaveBeenCalledWith('gift_claim', { p_token: token, p_guest: guest, p_gift: bike, p_ordered: false });
    expect(await res.json()).toEqual({ status: 'held', held_until: '2027-01-01T10:00:00Z', delivery: { address: '12 rue des Lilas' } });
    expect(d.trackGift).toHaveBeenCalledWith({ event: 'gift_claimed', properties: { case: 2 } });
    const four = deps({ gift_claim: { data: { status: 'ordered', held_until: null, new: true, delivery: null } } }, giftList());
    await handle(write({ op: 'claim', gift: books }), four);
    expect(four.rpc).toHaveBeenCalledWith('gift_claim', expect.objectContaining({ p_gift: books, p_ordered: true }));
  });

  it('says “taken” when another guest got there first (SC-001)', async () => {
    const res = await handle(write({ op: 'claim', gift: bike }), deps({ gift_claim: { refused: 'taken' } }, giftList()));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ status: 'taken' });
  });

  it('never holds a chip-in-only gift, nor one people chipped in on', async () => {
    const d = deps({}, giftList());
    expect((await handle(write({ op: 'claim', gift: swim }), d)).status).toBe(400);
    const chipped = giftList({ gifts: [gift({ raised_cents: 1000 })] });
    expect((await handle(write({ op: 'claim', gift: bike }), deps({}, chipped))).status).toBe(409);
    expect(d.rpc).not.toHaveBeenCalledWith('gift_claim', expect.anything());
  });

  it('records a chip-in with the gift’s currency and an app the family offers (FR-005)', async () => {
    const d = deps({ gift_chip_in: { data: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' } }, giftList());
    const res = await handle(write({ op: 'chip_in', gift: swim, amount_cents: 4500, currency: 'EUR', app: 'venmo', share: '25' }), d);
    expect(await res.json()).toEqual({ status: 'ok', chip_in: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' });
    expect(d.rpc).toHaveBeenCalledWith('gift_chip_in', { p_token: token, p_guest: guest, p_gift: swim, p_amount_cents: 4500, p_currency: 'USD', p_way_app: 'venmo' });
    expect(d.trackGift).toHaveBeenCalledWith({ event: 'gift_chip_in_sent', properties: { kind: 'fill', share: '25' } });
    expect((await handle(write({ op: 'chip_in', gift: swim, amount_cents: 4500, currency: 'USD', app: 'zelle', share: '25' }), d)).status).toBe(400);
    expect((await handle(write({ op: 'chip_in', gift: books, amount_cents: 4500, currency: 'USD', app: 'venmo', share: '25' }), d)).status).toBe(400);
  });

  it('confirms, releases and tells, sending events with no person in them', async () => {
    const d = deps({ gift_claim_confirm: { data: { status: 'ordered', changed: true } }, gift_claim_release: { data: true }, gift_tell: { data: true } }, giftList());
    expect((await handle(write({ op: 'confirm', gift: bike }), d)).status).toBe(200);
    expect((await handle(write({ op: 'release', gift: bike }), d)).status).toBe(200);
    const tell = { op: 'tell', gift: bike, chip_in: null, name: 'Mamie Claire', contact: 'claire@example.com', tracking: '1Z999', message: 'Happy birthday!' };
    expect((await handle(write(tell), d)).status).toBe(200);
    expect(d.rpc).toHaveBeenCalledWith('gift_tell', expect.objectContaining({ p_name: 'Mamie Claire', p_tracking: '1Z999', p_chip_in: null }));
    const sent = JSON.stringify(d.trackGift.mock.calls);
    expect(sent).toContain('gift_claim_confirmed');
    expect(sent).toContain('"reason":"guest"');
    expect(sent).toContain('"has_message":true');
    expect(sent).not.toMatch(/Mamie|claire@|1Z999|Happy/);
  });

  it('holds a gift for an hour while a guest chips in, and lets them send their part (2026-12-18)', async () => {
    const d = deps({ gift_chip_hold: { data: { held_until: '2027-01-01T10:00:00Z', new: true } } }, giftList());
    const res = await handle(write({ op: 'chip_hold', gift: swim }), d);
    expect(await res.json()).toEqual({ status: 'held', held_until: '2027-01-01T10:00:00Z', delivery: null });
    expect(d.rpc).toHaveBeenCalledWith('gift_chip_hold', { p_token: token, p_guest: guest, p_gift: swim });
    expect(d.trackGift).not.toHaveBeenCalled();
    // Not on a gift that takes no chip-ins, nor one chipped in up to its price.
    expect((await handle(write({ op: 'chip_hold', gift: books }), d)).status).toBe(400);
    const full = giftList({ gifts: [gift({ id: swim, shop_url: null, raised_cents: 18000, price_cents: 18000 })] });
    expect((await handle(write({ op: 'chip_hold', gift: swim }), deps({}, full))).status).toBe(409);
    // Their own hold lets them send; someone else's doesn't.
    const mine = giftList({ gifts: [gift({ id: swim, shop_url: null, taken: true, held: true, mine: 'chipping' })] });
    const sent = deps({ gift_chip_in: { data: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' } }, mine);
    expect((await handle(write({ op: 'chip_in', gift: swim, amount_cents: 4500, currency: 'USD', app: 'venmo', share: '25' }), sent)).status).toBe(200);
    const theirs = giftList({ gifts: [gift({ id: swim, shop_url: null, taken: true, held: true })] });
    expect((await handle(write({ op: 'chip_in', gift: swim, amount_cents: 4500, currency: 'USD', app: 'venmo', share: '25' }), deps({}, theirs))).status).toBe(409);
  });

  it('shows a closed list and takes nothing on it (2026-12-18)', async () => {
    const closed = giftList({ closed: true, gifts: [gift({ taken: true, held: true })] });
    const page = (await (await handle(get(`?token=${token}&guest=${guest}`), deps({}, closed))).json()) as { closed: boolean; gifts: { held: boolean }[] };
    expect(page.closed).toBe(true);
    expect(page.gifts[0]?.held).toBe(true);
    const d = deps({}, closed);
    expect((await handle(write({ op: 'claim', gift: bike }), d)).status).toBe(403);
    expect(d.rpc).not.toHaveBeenCalledWith('gift_claim', expect.anything());
  });

  it('gives the delivery address to a guest buying, not to one chipping in', async () => {
    const chipping = giftList({ delivery: { address: '12 rue des Lilas' }, gifts: [gift({ taken: true, held: true, mine: 'chipping' })] });
    const page = (await (await handle(get(`?token=${token}&guest=${guest}`), deps({}, chipping))).json()) as { delivery: unknown };
    expect(page.delivery).toBeNull();
  });

  it('refuses a guest write with no guest id, an unknown shape, or on a view-only link', async () => {
    const d = deps({}, giftList());
    expect((await handle(post({ token, op: 'claim', gift: bike }), d)).status).toBe(400);
    expect((await handle(write({ op: 'claim', gift: bike, extra: 1 }), d)).status).toBe(400);
    expect((await handle(write({ op: 'claim', gift: 'nope' }), d)).status).toBe(400);
    expect((await handle(write({ op: 'claim', gift: bike }), deps({}, giftList({ can_edit: false })))).status).toBe(403);
    expect((await handle(write({ op: 'claim', gift: '12345678-1234-4234-8234-123456789012' }), d)).status).toBe(410);
  });
});

describe('spec 114: a shared recipe list', () => {
  const family = '22222222-2222-4222-8222-222222222222';
  const quiche = '33333333-3333-4333-8333-333333333333';
  const soup = '44444444-4444-4444-8444-444444444444';
  const photo = `${family}/${quiche}/55555555-5555-4555-8555-555555555555.jpg`;
  const recipes = {
    type: 'recipe',
    name: 'Weeknight dinners',
    shared_by: ['Gabriel', 'Eva'],
    access: 'look',
    duration: 'none',
    expires_at: null,
    photo_prefix: `${family}/`,
    recipes: [
      { id: quiche, name: 'Quiche', total_minutes: 70, serves: 6, variant_count: 2, photo_path: photo },
      // A path outside the recipe's own folder is never signed.
      { id: soup, name: 'Soup', total_minutes: null, serves: 4, variant_count: 0, photo_path: photo },
    ],
  };

  it('is view only: the rows with a signed photo, never a path of their own', async () => {
    const d = deps({}, recipes);
    const res = await handle(get(`?token=${token}`), d);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({
      type: 'recipe',
      name: 'Weeknight dinners',
      shared_by: ['Gabriel', 'Eva'],
      can_edit: false,
      access: 'look',
      duration: 'none',
      expires_at: null,
      recipes: [
        { id: quiche, name: 'Quiche', total_minutes: 70, serves: 6, variant_count: 2, from: null, photo: `/storage/v1/object/sign/recipe-photos/${photo}?token=t` },
        { id: soup, name: 'Soup', total_minutes: null, serves: 4, variant_count: 0, from: null, photo: null },
      ],
    });
    expect(d.signRecipePhotos).toHaveBeenCalledWith([photo], expect.any(Number));
    expect(d.signPhotos).not.toHaveBeenCalled();
  });

  it('opens one recipe through the list’s own link', async () => {
    const shared = { recipe: { name: 'Quiche', photo_path: photo, steps: [], variants: [] }, photo_prefix: `${family}/${quiche}/` };
    const d = deps({ shared_list_recipe: { data: shared } });
    const res = await handle(get(`?token=${token}&recipe=${quiche}`), d);
    expect(res.status).toBe(200);
    expect(d.rpc).toHaveBeenCalledWith('shared_list_recipe', { p_token: token, p_recipe: quiche });
    const body = (await res.json()) as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(['recipe', 'signedPhotos']);
  });

  it('spec 115 NC-28: a public list’s page says nothing of whose it is, photos included', async () => {
    const d = deps({ shared_list_recipe: { data: { public: true, recipe: { name: 'Quiche', photo_path: photo, steps: [], variants: [] }, photo_prefix: `${family}/${quiche}/` } } }, { ...recipes, public: true });
    const page = await (await handle(get(`?token=${token}`), d)).text();
    expect(page).toContain('/functions/v1/list-sources?photo=recipe-photos');
    const one = (await (await handle(get(`?token=${token}&recipe=${quiche}`), d)).json()) as { recipe: { photo_path: string }; signedPhotos: Record<string, string> };
    expect(one.recipe.photo_path).toBe(photo.replace(family, quiche));
    expect(one.signedPhotos).toEqual({ [photo.replace(family, quiche)]: '/functions/v1/list-sources?photo=recipe-photos' });
    expect(page + JSON.stringify(one)).not.toContain(family);
    expect(d.signRecipePhotos).not.toHaveBeenCalled();
    expect(d.sealPhoto).toHaveBeenCalledWith('recipe-photos', photo);
  });

  it('SC-004: a recipe that left the list, or a made-up id, is not shared', async () => {
    const gone = await handle(get(`?token=${token}&recipe=${soup}`), deps());
    expect(gone.status).toBe(404);
    expect(await gone.json()).toEqual({ status: 'not_shared' });
    const d = deps();
    expect((await handle(get(`?token=${token}&recipe=../x`), d)).status).toBe(404);
    expect(d.rpc).not.toHaveBeenCalled();
  });
});

describe('people with the link edit (spec 117)', () => {
  const editable = { ...list, access: 'edit' };
  const item = { name: 'Rug', price_cents: null, currency: null, shop_url: null, note: '', tags: ['Salon'] };
  const gift = '22222222-2222-4222-8222-222222222222';
  const send = async (d: Deps, body: Record<string, unknown>) => {
    const res = await handle(post({ token, guest, ...body }), d);
    return { status: res.status, body: await res.json() };
  };

  it('saves a whole note over the version it started from, and counts it (FR-003)', async () => {
    const d = deps({ shared_list_save: { data: { status: 'ok', first: true } } });
    expect(await send(d, { op: 'save', body: 'New', version })).toEqual({ status: 200, body: { status: 'ok' } });
    expect(d.rpc).toHaveBeenCalledWith('shared_list_save', { p_token: token, p_guest: guest, p_body: 'New', p_version: version, p_added: false });
    expect(d.trackEdit).toHaveBeenCalledWith({ type: 'classic', action: 'text' });
  });

  it('says so when the list changed since (SC-003), and sends no event', async () => {
    const d = deps({ shared_list_save: { data: { status: 'moved' } } });
    expect(await send(d, { op: 'save', body: 'New', version })).toEqual({ status: 200, body: { status: 'moved' } });
    expect(d.trackEdit).not.toHaveBeenCalled();
  });

  it('adds a line to the text as it is now, and tries again when someone saves meanwhile', async () => {
    const d = deps({}, editable);
    let saves = 0;
    d.rpc.mockImplementation(async (fn: string) => (fn === 'shared_list' ? { data: editable } : { data: { status: ++saves === 1 ? 'moved' : 'ok', first: false } }));
    expect(await send(d, { op: 'add_line', line: ' Hooks ' })).toEqual({ status: 200, body: { status: 'ok' } });
    expect(saves).toBe(2);
    expect(d.rpc).toHaveBeenLastCalledWith('shared_list_save', { p_token: token, p_guest: guest, p_body: '- [ ] Gutters\n- [ ] Hooks', p_version: version, p_added: true });
    expect(d.trackEdit).not.toHaveBeenCalled();
  });

  it('adds no line to a link that only ticks, or a text that is full', async () => {
    const ticks = deps();
    expect(await send(ticks, { op: 'add_line', line: 'Hooks' })).toEqual({ status: 403, body: { status: 'read_only' } });
    expect(ticks.rpc).toHaveBeenCalledTimes(1);
    const full = deps({}, { ...editable, body: `- [ ] ${'x'.repeat(LIST_BODY_MAX - 6)}` });
    expect(await send(full, { op: 'add_line', line: 'Hooks' })).toEqual({ status: 413, body: { status: 'too_long' } });
  });

  it('adds and changes an item with the shop named by its address, never fetched (FR-004, FR-006)', async () => {
    const d = deps({ shared_list_item: { data: { status: 'ok', gift, first: true } } });
    expect(await send(d, { op: 'item_add', item: { ...item, shop_url: 'https://www.kavehome.com/rug' } })).toEqual({ status: 200, body: { status: 'ok', gift } });
    expect(d.rpc).toHaveBeenCalledWith('shared_list_item', { p_token: token, p_guest: guest, p_op: 'add', p_item: { ...item, shop_url: 'https://www.kavehome.com/rug', shop_name: 'kavehome.com' } });
    expect(d.trackEdit).toHaveBeenCalledWith({ type: 'gift', action: 'add' });
    await send(d, { op: 'item_edit', gift, item });
    expect(d.rpc).toHaveBeenLastCalledWith('shared_list_item', { p_token: token, p_guest: guest, p_op: 'edit', p_gift: gift, p_item: { ...item, shop_name: null } });
  });

  it('deletes an item and brings it back', async () => {
    const d = deps({ shared_list_item: { data: { status: 'ok', gift, first: false } } });
    await send(d, { op: 'item_delete', gift });
    expect(d.rpc).toHaveBeenLastCalledWith('shared_list_item', { p_token: token, p_guest: guest, p_op: 'delete', p_gift: gift });
    await send(d, { op: 'item_restore', gift });
    expect(d.rpc).toHaveBeenLastCalledWith('shared_list_item', { p_token: token, p_guest: guest, p_op: 'restore', p_gift: gift });
  });

  it('refuses what the app\'s own rules refuse, before the database', async () => {
    const d = deps();
    for (const body of [
      { op: 'item_add', item: { ...item, name: ' ' } },
      { op: 'item_add', item: { ...item, photo_path: 'x' } },
      { op: 'item_add', item: { ...item, shop_url: 'http://shop.example/x' } },
      { op: 'item_add', item: { ...item, shop_url: 'https://kavehome.com@evil.example/x' } },
      { op: 'item_edit', item },
      { op: 'item_delete', gift: 'x' },
      { op: 'save', body: 'x'.repeat(LIST_BODY_MAX + 1), version },
      { op: 'save', body: 'x', version: 'x' },
      { op: 'save', body: 'x', version, name: 'Renamed' },
      { op: 'add_line', line: '' },
      { op: 'save', body: 'x', version, guest: 'nobody' },
    ])
      expect((await send(d, body)).status).toBe(400);
    expect(d.rpc).not.toHaveBeenCalled();
  });

  it('keeps requests to 4 KB, a saved text to 64 KB (FR-006)', async () => {
    const d = deps({ shared_list_save: { data: { status: 'ok' } } });
    expect((await send(d, { op: 'item_add', item: { ...item, note: 'é'.repeat(3000) } })).status).toBe(413);
    expect((await send(d, { op: 'save', body: 'é'.repeat(15000), version })).status).toBe(200);
    expect((await send(d, { op: 'save', body: '漢'.repeat(20000), version }).then((r) => r.status))).toBe(200);
    expect((await send(d, { op: 'save', body: '\n'.repeat(40000), version })).status).toBe(413);
  });

  it('gives each refusal its own answer', async () => {
    for (const [why, status] of [['not_shared', 404], ['read_only', 403], ['too_many', 429], ['gone', 410], ['full', 409]] as const) {
      const d = deps({ shared_list_item: { refused: why } });
      expect(await send(d, { op: 'item_delete', gift })).toEqual({ status, body: { status: why } });
    }
  });

  it('reads a refusal the database answers, so that it counts, as one it raises', async () => {
    for (const [why, status] of [['gone', 410], ['full', 409]] as const) {
      const d = deps({ shared_list_item: { data: { status: why } } });
      expect(await send(d, { op: 'item_delete', gift })).toEqual({ status, body: { status: why } });
    }
  });

  it('passes the guest with a tick, and works when the event can\'t be sent', async () => {
    const d = deps({ shared_list_tick: { data: 'ok' }, shared_list_item: { data: { status: 'ok', first: true } } });
    await send(d, { op: 'tick', line: 0, checked: true, version });
    expect(d.rpc).toHaveBeenCalledWith('shared_list_tick', { p_token: token, p_line: 0, p_checked: true, p_version: version, p_guest: guest });
    d.trackEdit.mockRejectedValue(new Error('down'));
    expect((await send(d, { op: 'item_delete', gift })).status).toBe(200);
  });
});

describe('people with the link edit movie and recipe lists (spec 120)', () => {
  const row = '22222222-2222-4222-8222-222222222222';
  const film = { id: 603, title: 'The Matrix', release_date: '1999-03-30', runtime: 136, overview: 'A hacker.', poster_path: '/matrix.jpg', genres: [], credits: {}, videos: {} };
  const send = async (d: Deps, body: Record<string, unknown>) => {
    const res = await handle(post({ token, guest, ...body }), d);
    return { status: res.status, body: await res.json() };
  };
  const movies = (answers: Record<string, Answer> = {}) => {
    const d = deps({ shared_titles_call: { data: true }, shared_list_title: { data: { status: 'ok', first: true } }, ...answers });
    return { ...d, film: { ...d.film, fetch: vi.fn(async () => Response.json(film)) } };
  };
  const add = { op: 'title_add', tmdb_id: 603, kind: 'movie', language: 'en' };

  it('adds a title with the film database’s details, never the guest’s (FR-004)', async () => {
    const d = movies();
    expect(await send(d, add)).toEqual({ status: 200, body: { status: 'ok' } });
    expect(d.rpc).toHaveBeenNthCalledWith(1, 'shared_titles_call', { p_token: token });
    expect(d.rpc).toHaveBeenNthCalledWith(2, 'shared_list_title', { p_token: token, p_guest: guest, p_op: 'add', p_details: expect.objectContaining({ tmdb_id: 603, kind: 'movie', title: 'The Matrix', year: 1999 }) });
    expect(d.trackEdit).toHaveBeenCalledWith({ type: 'movie', action: 'add' });
    expect((await send(d, { ...add, title: 'Mine' })).status).toBe(400);
  });

  it('searches only through a link that edits a movie list, so many times an hour', async () => {
    const search = { op: 'title_search', query: 'matrix', language: 'en' };
    const d = movies();
    d.film.fetch.mockResolvedValue(Response.json({ results: [{ ...film, media_type: 'movie' }] }));
    expect(await send(d, search)).toEqual({ status: 200, body: { titles: [{ tmdb_id: 603, kind: 'movie', title: 'The Matrix', year: 1999, poster_path: '/matrix.jpg' }], people: [] } });
    for (const [answer, status] of [[{ refused: 'read_only' }, 403], [{ refused: 'not_shared' }, 404], [{ data: false }, 429]] as const) {
      const no = movies({ shared_titles_call: answer });
      expect((await send(no, search)).status).toBe(status);
      expect((await send(no, add)).status).toBe(status);
      expect(no.film.fetch).not.toHaveBeenCalled();
    }
    expect((await send(d, { ...search, query: ' ' })).status).toBe(400);
  });

  it('says when the film database can’t answer, or doesn’t have the title', async () => {
    const d = movies();
    d.film.fetch.mockRejectedValue(new Error('down'));
    expect(await send(d, add)).toEqual({ status: 503, body: { status: 'unavailable' } });
    d.film.fetch.mockResolvedValue(new Response('{}', { status: 404 }));
    expect((await send(d, add)).status).toBe(410);
    expect((await send({ ...d, film: { ...d.film, key: '' } }, add)).status).toBe(503);
  });

  it('takes a title or a recipe off the list, and puts it back', async () => {
    const d = movies({ shared_list_recipe_out: { data: { status: 'ok', first: true } } });
    await send(d, { op: 'title_delete', title: row });
    expect(d.rpc).toHaveBeenLastCalledWith('shared_list_title', { p_token: token, p_guest: guest, p_op: 'delete', p_title: row });
    await send(d, { op: 'title_restore', title: row });
    expect(d.rpc).toHaveBeenLastCalledWith('shared_list_title', { p_token: token, p_guest: guest, p_op: 'restore', p_title: row });
    await send(d, { op: 'recipe_remove', recipe: row });
    expect(d.rpc).toHaveBeenLastCalledWith('shared_list_recipe_out', { p_token: token, p_guest: guest, p_recipe: row, p_restore: false });
    expect(d.trackEdit).toHaveBeenLastCalledWith({ type: 'recipe', action: 'delete' });
    await send(d, { op: 'recipe_restore', recipe: row });
    expect(d.rpc).toHaveBeenLastCalledWith('shared_list_recipe_out', { p_token: token, p_guest: guest, p_recipe: row, p_restore: true });
  });

  it('shows whose a recipe is, with a photo link that says nothing of its folder (FR-005)', async () => {
    const other = '66666666-6666-4666-8666-666666666666';
    const file = '55555555-5555-4555-8555-555555555555.jpg';
    const real = `${other}/${other}/${file}`;
    const mine = '22222222-2222-4222-8222-222222222222';
    const recipe = { id: row, name: 'Tagine', total_minutes: 90, serves: 4, variant_count: 0, photo_path: `${mine}/${row}/${file}`, from: 'The Martins', photo_from: real };
    const d = deps(
      { shared_list_recipe: { data: { recipe: { name: 'Tagine', photo_path: `${mine}/${row}/${file}`, steps: [], variants: [] }, photo_prefix: `${mine}/${row}/`, photo_from: `${other}/${other}/` } } },
      { type: 'recipe', name: 'Dinners', shared_by: ['Eva'], access: 'edit', duration: 'none', expires_at: null, photo_prefix: `${mine}/`, recipes: [recipe] },
    );
    const page = await (await handle(get(`?token=${token}`), d)).json();
    expect(page).toMatchObject({ access: 'edit', can_edit: false, recipes: [{ from: 'The Martins', photo: '/functions/v1/list-sources?photo=recipe-photos' }] });
    const one = (await (await handle(get(`?token=${token}&recipe=${row}`), d)).json()) as { signedPhotos: unknown };
    expect(one.signedPhotos).toEqual({ [`${mine}/${row}/${file}`]: '/functions/v1/list-sources?photo=recipe-photos' });
    expect(d.sealPhoto).toHaveBeenCalledWith('recipe-photos', real);
    expect(JSON.stringify([page, one])).not.toContain(other);
  });
});
