import { describe, expect, it, vi } from 'vitest';
import { handle, isPrivateAddress, MAX_BYTES, USER_AGENT, type Deps } from '../../supabase/functions/gift-preview/handler';
import { readPage } from '../../supabase/functions/gift-preview/page';

// Spec 107: gift-preview (supabase/functions/gift-preview), with a fake network and database.
const PUBLIC = '93.184.215.14';

function html(body: string, init: ResponseInit = {}) {
  return new Response(body, { status: 200, ...init, headers: { 'Content-Type': 'text/html; charset=utf-8', ...(init.headers ?? {}) } });
}

function deps(pages: Record<string, () => Response>, dns: Record<string, string[]> = {}): Deps & { fetch: ReturnType<typeof vi.fn>; allow: ReturnType<typeof vi.fn> } {
  return {
    allow: vi.fn(async () => true),
    resolve: async (host) => dns[host] ?? [PUBLIC],
    fetch: vi.fn(async (url: string) => {
      const page = pages[url];
      if (!page) throw new TypeError('connection refused');
      return page();
    }),
  };
}

const call = (body: unknown, token = 'member-jwt') =>
  new Request('http://kong:8000/functions/v1/gift-preview', {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: JSON.stringify(body),
  });
const preview = (url: string) => call({ op: 'preview', url });

const product = `<!doctype html><html><head><title>Balance bike | Le Petit Atelier</title>
<meta property="og:title" content="OG bike"><meta property="og:image" content="https://cdn.shop.example/og.jpg">
<script type="application/ld+json">{"@context":"https://schema.org","@type":"Product","name":"Wooden balance bike","image":["/img/1.jpg","https://cdn.shop.example/2.jpg"],
"offers":{"@type":"Offer","price":"129.00","priceCurrency":"USD","seller":{"@type":"Organization","name":"Le Petit Atelier"}}}</script></head><body></body></html>`;

describe('gift-preview: reading the page (FR-004, SC-001)', () => {
  it('JSON-LD first: name, price, currency, shop, photos made absolute', async () => {
    const d = deps({ 'https://shop.example/bike': () => html(product) });
    const res = await handle(preview('https://shop.example/bike'), d);
    expect(await res.json()).toEqual({
      status: 'ok',
      preview: {
        name: 'Wooden balance bike',
        price_cents: 12900,
        currency: 'USD',
        shop_name: 'Le Petit Atelier',
        images: ['https://shop.example/img/1.jpg', 'https://cdn.shop.example/2.jpg', 'https://cdn.shop.example/og.jpg'],
      },
    });
    expect(d.fetch).toHaveBeenCalledWith('https://shop.example/bike', expect.objectContaining({ redirect: 'manual', headers: expect.objectContaining({ 'User-Agent': USER_AGENT }) }));
  });

  it('Open Graph when there is no JSON-LD', () => {
    const page = `<meta property="og:title" content="Rainbow stacker &amp; rings"><meta property="og:site_name" content="Wood Toys">
      <meta property="product:price:amount" content="64.5"><meta property="product:price:currency" content="eur">
      <meta property="og:image" content="//cdn.woodtoys.co/a.jpg"><meta property="og:image" content="http://elsewhere.example/b.jpg">`;
    expect(readPage(page, new URL('https://woodtoys.co/p/1'))).toEqual({
      name: 'Rainbow stacker & rings',
      price_cents: 6450,
      currency: 'EUR',
      shop_name: 'Wood Toys',
      images: ['https://cdn.woodtoys.co/a.jpg'],
    });
  });

  it('only the title when that is all there is, the shop from the address', () => {
    expect(readPage('<html><head><title>  Board books,\n set of 4 </title></head></html>', new URL('https://www.bookshop.org/b'))).toEqual({
      name: 'Board books, set of 4',
      price_cents: null,
      currency: null,
      shop_name: 'bookshop.org',
      images: [],
    });
  });

  it('a page with nothing usable says no_data', async () => {
    const d = deps({ 'https://shop.example/empty': () => html('<html><body>Hi</body></html>') });
    expect(await (await handle(preview('https://shop.example/empty'), d)).json()).toEqual({ status: 'failed', reason: 'no_data' });
  });

  it('keeps at most 8 photos, and a JSON-LD price from an AggregateOffer', () => {
    const images = Array.from({ length: 12 }, (_, i) => `"https://cdn.example/${i}.jpg"`).join(',');
    const page = `<script type="application/ld+json">[{"@graph":[{"@type":"Product","name":"Set","image":[${images}],"offers":{"@type":"AggregateOffer","lowPrice":2500,"priceCurrency":"JPY"}}]}]</script>`;
    const p = readPage(page, new URL('https://shop.example/x'));
    expect(p.images).toHaveLength(8);
    expect(p.price_cents).toBe(2500);
    expect(p.currency).toBe('JPY');
  });
});

describe('gift-preview: safety (FR-010, SC-002)', () => {
  it('refuses http, other ports, passwords and local names before any request', async () => {
    for (const url of ['http://169.254.169.254/latest/meta-data', 'https://localhost/', 'https://169.254.169.254/', 'https://10.0.0.5/', 'https://[::1]/', 'https://shop.example:8443/', 'https://u:p@shop.example/', 'https://kong/', 'https://db.internal/']) {
      const d = deps({});
      expect(await (await handle(preview(url), d)).json(), url).toEqual({ status: 'failed', reason: 'blocked' });
      expect(d.fetch).not.toHaveBeenCalled();
    }
  });

  it('refuses a name that resolves to a private address', async () => {
    const d = deps({}, { 'sneaky.example': ['93.184.215.14', '192.168.1.10'] });
    expect(await (await handle(preview('https://sneaky.example/'), d)).json()).toEqual({ status: 'failed', reason: 'blocked' });
    expect(d.fetch).not.toHaveBeenCalled();
  });

  it('checks every redirect: one to a private address is refused', async () => {
    const d = deps(
      { 'https://shop.example/go': () => new Response(null, { status: 302, headers: { Location: 'https://inside.example/admin' } }) },
      { 'inside.example': ['10.1.2.3'] },
    );
    expect(await (await handle(preview('https://shop.example/go'), d)).json()).toEqual({ status: 'failed', reason: 'blocked' });
    expect(d.fetch).toHaveBeenCalledTimes(1);
  });

  it('follows at most 3 redirects', async () => {
    const hop = (n: number) => () => new Response(null, { status: 301, headers: { Location: `/r${n + 1}` } });
    const d = deps({ 'https://shop.example/r0': hop(0), 'https://shop.example/r1': hop(1), 'https://shop.example/r2': hop(2), 'https://shop.example/r3': hop(3), 'https://shop.example/r4': () => html(product) });
    expect(await (await handle(preview('https://shop.example/r0'), d)).json()).toEqual({ status: 'failed', reason: 'no_data' });
    expect(d.fetch).toHaveBeenCalledTimes(4);
  });

  it('a redirect to a public page is followed', async () => {
    const d = deps({ 'https://shop.example/short': () => new Response(null, { status: 301, headers: { Location: '/bike' } }), 'https://shop.example/bike': () => html(product) });
    expect(((await (await handle(preview('https://shop.example/short'), d)).json()) as { status: string }).status).toBe('ok');
  });

  it('refuses a 10 MB page, said or streamed', async () => {
    const big = 'x'.repeat(10 * 1024 * 1024);
    const said = deps({ 'https://shop.example/big': () => html('', { headers: { 'Content-Length': String(big.length) } }) });
    expect(await (await handle(preview('https://shop.example/big'), said)).json()).toEqual({ status: 'failed', reason: 'blocked' });
    const streamed = deps({ 'https://shop.example/big': () => html(`<title>Big</title>${big}`) });
    expect(await (await handle(preview('https://shop.example/big'), streamed)).json()).toEqual({ status: 'failed', reason: 'blocked' });
    expect(MAX_BYTES).toBe(2 * 1024 * 1024);
  });

  it('a page that takes too long says timeout', async () => {
    vi.useFakeTimers();
    try {
      const d: Deps = {
        allow: async () => true,
        resolve: async () => [PUBLIC],
        fetch: (_url, init) => new Promise((_resolve, reject) => init.signal?.addEventListener('abort', () => reject(new DOMException('timed out', 'TimeoutError')))),
      };
      const pending = handle(preview('https://slow.example/'), d);
      await vi.advanceTimersByTimeAsync(5001);
      expect(await (await pending).json()).toEqual({ status: 'failed', reason: 'timeout' });
    } finally {
      vi.useRealTimers();
    }
  });

  it('knows private addresses, IPv4 and IPv6', () => {
    for (const a of ['127.0.0.1', '10.0.0.1', '172.20.1.1', '192.168.0.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '::1', '::', 'fe80::1', 'fd00::1', '::ffff:10.0.0.1', '::ffff:7f00:1', '64:ff9b::a00:1', 'nonsense']) {
      expect(isPrivateAddress(a), a).toBe(true);
    }
    for (const a of ['93.184.215.14', '8.8.8.8', '2606:4700:4700::1111', '::ffff:8.8.8.8']) expect(isPrivateAddress(a), a).toBe(false);
  });

  it('members only, 30 an hour', async () => {
    const d = deps({ 'https://shop.example/bike': () => html(product) });
    expect((await handle(call({ op: 'preview', url: 'https://shop.example/bike' }, ''), d)).status).toBe(401);
    d.allow.mockResolvedValueOnce(null);
    expect((await handle(preview('https://shop.example/bike'), d)).status).toBe(401);
    d.allow.mockResolvedValueOnce(false);
    const res = await handle(preview('https://shop.example/bike'), d);
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ status: 'too_many' });
    expect(d.fetch).not.toHaveBeenCalled();
  });

  it('answers only POST with a known op and an address', async () => {
    const d = deps({});
    expect((await handle(new Request('http://kong:8000/functions/v1/gift-preview'), d)).status).toBe(405);
    expect((await handle(call({ op: 'fetch', url: 'https://shop.example/' }), d)).status).toBe(400);
    expect((await handle(call({ op: 'preview', url: 'not a url' }), d)).status).toBe(400);
    expect((await handle(call({ op: 'preview', url: `https://shop.example/${'x'.repeat(3000)}` }), d)).status).toBe(400);
  });
});

describe('gift-preview: the picked photo (FR-005)', () => {
  it('returns an image’s bytes, counted apart', async () => {
    const d = deps({ 'https://cdn.shop.example/2.jpg': () => new Response(new Uint8Array([0xff, 0xd8, 0xff]), { headers: { 'Content-Type': 'image/jpeg' } }) });
    const res = await handle(call({ op: 'photo', url: 'https://cdn.shop.example/2.jpg' }), d);
    expect(await res.json()).toEqual({ status: 'ok', type: 'image/jpeg', data: '/9j/' });
    expect(d.allow).toHaveBeenCalledWith('member-jwt', true);
  });

  it('refuses anything that isn’t an image', async () => {
    const d = deps({ 'https://cdn.shop.example/x': () => html(product) });
    expect(await (await handle(call({ op: 'photo', url: 'https://cdn.shop.example/x' }), d)).json()).toEqual({ status: 'failed', reason: 'no_data' });
  });
});

describe('gift-preview: hardening after the security review', () => {
  it('refuses site-local, IPv4-translated and local-use NAT64 addresses', () => {
    expect(isPrivateAddress('fec0::1')).toBe(true);
    expect(isPrivateAddress('::ffff:0:10.0.0.1')).toBe(true);
    expect(isPrivateAddress('::ffff:0:8.8.8.8')).toBe(false);
    expect(isPrivateAddress('64:ff9b:1::8.8.8.8')).toBe(true);
  });

  it('a page of unclosed scripts and titles reads fast', () => {
    const html = '<script type="application/ld+json">'.repeat(40_000) + '<title>'.repeat(40_000) + '<meta property="og:title"'.repeat(40_000);
    const started = performance.now();
    const page = readPage(html, new URL('https://shop.example/p'));
    expect(performance.now() - started).toBeLessThan(1000);
    expect(page.name).toBeNull();
  });
});
