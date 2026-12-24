import { describe, expect, it, vi } from 'vitest';
import { handle, isPrivateAddress, MAX_BYTES, MAX_PHOTO_BYTES, TIMEOUT_MS, USER_AGENTS, type Deps } from '../../supabase/functions/gift-preview/handler';
import { nameFromAddress, readPage } from '../../supabase/functions/gift-preview/page';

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
    expect(d.fetch).toHaveBeenCalledWith('https://shop.example/bike', expect.objectContaining({ redirect: 'manual', headers: expect.objectContaining({ 'User-Agent': USER_AGENTS[0] }) }));
  });

  it('Open Graph when there is no JSON-LD', () => {
    const page = `<meta property="og:title" content="Rainbow stacker &amp; rings"><meta property="og:site_name" content="Wood Toys">
      <meta property="product:price:amount" content="64.5"><meta property="product:price:currency" content="eur">
      <meta property="og:image" content="//cdn.woodtoys.co/a.jpg"><meta property="og:image" content="http://elsewhere.example/b.jpg"><meta property="og:image" content="http://elsewhere.example:8080/c.jpg">`;
    expect(readPage(page, new URL('https://woodtoys.co/p/1'))).toEqual({
      name: 'Rainbow stacker & rings',
      price_cents: 6450,
      currency: 'EUR',
      shop_name: 'Wood Toys',
      // An http photo is asked for over https; one on another port is dropped.
      images: ['https://cdn.woodtoys.co/a.jpg', 'https://elsewhere.example/b.jpg'],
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

  it('follows at most 6 redirects', async () => {
    const hop = (n: number) => () => new Response(null, { status: 301, headers: { Location: `/r${n + 1}` } });
    const d = deps({ 'https://shop.example/r0': hop(0), 'https://shop.example/r1': hop(1), 'https://shop.example/r2': hop(2), 'https://shop.example/r3': hop(3), 'https://shop.example/r4': hop(4), 'https://shop.example/r5': hop(5), 'https://shop.example/r6': hop(6), 'https://shop.example/r7': () => html(product) });
    expect(await (await handle(preview('https://shop.example/r0'), d)).json()).toEqual({ status: 'failed', reason: 'no_data' });
    // As a link preview, then once more as a browser.
    expect(d.fetch).toHaveBeenCalledTimes(14);
  });

  it('a redirect to a public page is followed', async () => {
    const d = deps({ 'https://shop.example/short': () => new Response(null, { status: 301, headers: { Location: '/bike' } }), 'https://shop.example/bike': () => html(product) });
    expect(((await (await handle(preview('https://shop.example/short'), d)).json()) as { status: string }).status).toBe('ok');
  });

  it('reads only the first 3 MB of a page, and refuses a photo over 5 MB, said or streamed', async () => {
    const big = 'x'.repeat(10 * 1024 * 1024);
    const d = deps({ 'https://shop.example/big': () => html(`${product}${big}`), 'https://shop.example/late': () => html(`${big}${product}`) });
    expect(await (await handle(preview('https://shop.example/big'), d)).json()).toMatchObject({ status: 'ok', preview: { name: 'Wooden balance bike' } });
    expect(await (await handle(preview('https://shop.example/late'), d)).json()).toEqual({ status: 'failed', reason: 'no_data' });
    expect(MAX_BYTES).toBe(3 * 1024 * 1024);

    const photo = new Uint8Array(MAX_PHOTO_BYTES + 1);
    photo.set([0xff, 0xd8, 0xff]);
    for (const response of [() => new Response(photo), () => new Response('', { headers: { 'Content-Length': String(MAX_PHOTO_BYTES + 1) } })]) {
      const p = deps({ 'https://cdn.example/a.jpg': response });
      expect(await (await handle(call({ op: 'photo', url: 'https://cdn.example/a.jpg' }), p)).json()).toEqual({ status: 'failed', reason: 'blocked' });
      expect(p.fetch).toHaveBeenCalledTimes(1);
    }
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
      await vi.advanceTimersByTimeAsync(TIMEOUT_MS + 1);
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

  it('a page of references to references, or of nothing but "<", reads fast', () => {
    const refs = (id: string, n: number) => Array.from({ length: n }, () => ({ '@id': id }));
    const graph = { '@graph': [{ '@type': 'Product', name: 'Set', hasVariant: refs('#v', 2000) }, { '@id': '#v', offers: refs('#o', 2000) }, { '@id': '#o', offers: refs('#p', 2000) }, { '@id': '#p', price: '5', priceCurrency: 'EUR' }] };
    const signs = '<'.repeat(1_000_000);
    const started = performance.now();
    expect(readPage(`<script type="application/ld+json">${JSON.stringify(graph)}</script>`, new URL('https://shop.example/p'))).toMatchObject({ name: 'Set', price_cents: 500 });
    readPage(`<title>${signs}</title>`, new URL('https://shop.example/p'));
    readPage(`<script type="application/ld+json">{"@type":"Product","name":"${signs}"}</script>`, new URL('https://shop.example/p'));
    expect(performance.now() - started).toBeLessThan(1000);
  });

  it('a page of unclosed scripts and titles reads fast', () => {
    const html = '<script type="application/ld+json">'.repeat(40_000) + '<title>'.repeat(40_000) + '<meta property="og:title"'.repeat(40_000);
    const started = performance.now();
    const page = readPage(html, new URL('https://shop.example/p'));
    expect(performance.now() - started).toBeLessThan(1000);
    expect(page.name).toBeNull();
  });
});

describe('gift-preview: many more shops (spec 113)', () => {
  const at = new URL('https://www.kavehome.example/fr/fr/p/lampe');
  const ld = (json: string) => `<script type="application/ld+json">${json}</script>`;

  it('reads JSON-LD shops get wrong: line breaks, trailing commas, CDATA, encoded, full type names', () => {
    const good = { name: 'Lampe de table', price_cents: 12999, currency: 'EUR' };
    for (const [why, block] of [
      ['line break in text', '{"@type":"Product","name":"Lampe de table","description":"une\nligne","offers":{"price":129.99,"priceCurrency":"EUR"}}'],
      ['trailing commas', '{"@type":"Product","name":"Lampe de table","offers":[{"price":"129,99","priceCurrency":"EUR",},],}'],
      ['CDATA', '//<![CDATA[\n{"@type":"Product","name":"Lampe de table","offers":{"price":"129.99","priceCurrency":"EUR"}}\n//]]>'],
      ['encoded', '{&quot;@type&quot;:&quot;Product&quot;,&quot;name&quot;:&quot;Lampe de table&quot;,&quot;offers&quot;:{&quot;price&quot;:129.99,&quot;priceCurrency&quot;:&quot;EUR&quot;}}'],
      ['type address', '{"@type":["https://schema.org/Product"],"name":"Lampe de table","offers":{"price":"129.99 €"}}'],
      ['deeper', '{"@type":"WebPage","mainEntity":{"@type":"Product","name":"Lampe de table","offers":{"@id":"#o"}},"@graph":[{"@id":"#o","@type":"Offer","price":"129.99","priceCurrency":"EUR"}]}'],
      ['crossed-out price', '{"@type":"Product","name":"Lampe de table","offers":{"priceCurrency":"EUR","priceSpecification":[{"priceType":"https://schema.org/ListPrice","price":199},{"price":129.99}]}}'],
      ['price on a variant', '{"@type":"ProductGroup","name":"Lampe de table","hasVariant":[{"@type":"Product","name":"Lampe verte","offers":{"price":129.99,"priceCurrency":"EUR"}}]}'],
    ] as const) {
      expect(readPage(ld(block), at), why).toMatchObject(good);
    }
    // Quotes written as entities inside a valid block stay text.
    expect(readPage(ld('{"@type":"Product","name":"Table &quot;Oslo&quot; en ch&ecirc;ne &Eacute;t&eacute;"}'), at).name).toBe('Table "Oslo" en chêne Été');
  });

  it('never takes a related product for the page’s own', () => {
    expect(readPage(ld('{"@type":"WebPage","isRelatedTo":[{"@type":"Product","name":"Autre"}]}') + '<title>Lampe | Kave Home</title>', new URL('https://kavehome.com/p')).name).toBe('Lampe');
  });

  it.each([
    ['1 299,00 €', 129900],
    ['1\u202f299,00\u00a0€', 129900],
    ['1.299,00', 129900],
    ['1.299 €', 129900],
    ['1,299.00', 129900],
    ['1,299', 129900],
    ['à partir de 49,90 €', 4990],
    ['129.0000', 12900],
    ['49.9', 4990],
    ['gratuit', null],
    ['-5', null],
    ['0', null],
  ])('reads the price %s', (text, cents) => {
    expect(readPage(`<meta property="og:title" content="x"><meta property="product:price:amount" content="${text}">`, at).price_cents).toBe(cents);
  });

  it('microdata, and Twitter’s labelled price', () => {
    const micro = `<div itemscope itemtype="http://schema.org/Product"><h1 itemprop="name">Fauteuil <b>Oslo</b></h1><img itemprop="image" src="/f.jpg">
      <div itemprop="offers" itemscope><span class="p" itemprop="price" content="349.00">349 €</span><meta itemprop="priceCurrency" content="EUR"></div></div>`;
    expect(readPage(micro, at)).toMatchObject({ name: 'Fauteuil', price_cents: 34900, currency: 'EUR', images: ['https://www.kavehome.example/f.jpg'] });
    const twitter = '<meta name="twitter:title" content="Knife"><meta name="twitter:label1" content="Price"><meta name="twitter:data1" content="£45.00"><meta name="twitter:image:src" content="https://c.example/k.jpg">';
    expect(readPage(twitter, at)).toMatchObject({ name: 'Knife', price_cents: 4500, currency: 'GBP', images: ['https://c.example/k.jpg'] });
  });

  it('reads the charset the page declares when its header doesn’t', async () => {
    const bytes = Uint8Array.from('<meta charset="iso-8859-1"><title>Canap\u00e9 en ch\u00eane</title>', (c) => c.charCodeAt(0));
    const d = deps({ 'https://shop.example/c': () => new Response(bytes, { headers: { 'Content-Type': 'text/html' } }) });
    expect(await (await handle(preview('https://shop.example/c'), d)).json()).toMatchObject({ preview: { name: 'Canapé en chêne' } });
  });

  it('asks again as a browser when the first try is refused; both say who we are', async () => {
    const d = deps({});
    d.fetch.mockImplementation(async (_url: string, init: RequestInit) => ((init.headers as Record<string, string>)['User-Agent'] === USER_AGENTS[0] ? new Response('no', { status: 403 }) : html(product)));
    expect(await (await handle(preview('https://shop.example/bike'), d)).json()).toMatchObject({ status: 'ok', preview: { price_cents: 12900 } });
    expect(d.fetch).toHaveBeenCalledTimes(2);
    for (const ua of USER_AGENTS) expect(ua).toContain('OurCocon/1.0; +https://ourcocon.com');
  });

  it('a shop that refuses, or asks for a robot check, gives the name in its address and says why', async () => {
    const url = 'https://www.zara.example/fr/fr/pantalon-baggy-a-carreaux-vichy-p01165813.html?v1=590953961';
    for (const page of [() => new Response('no', { status: 403 }), () => html('<title>Access Denied</title>'), () => html('<title>shop</title><script src="https://geo.captcha-delivery.com/c.js"></script>')]) {
      const d = deps({ [url]: page });
      expect(await (await handle(preview(url), d)).json()).toEqual({
        status: 'ok',
        unread: 'blocked',
        preview: { name: 'Pantalon baggy a carreaux vichy', price_cents: null, currency: null, shop_name: 'zara.example', images: [] },
      });
      expect(d.fetch).toHaveBeenCalledTimes(2);
    }
    // No words in the address, or no such page: nothing made up.
    const ref = 'https://www.redoute.example/ppdp/prod-549283999.aspx';
    expect(await (await handle(preview(ref), deps({ [ref]: () => new Response('no', { status: 403 }) }))).json()).toEqual({ status: 'failed', reason: 'blocked' });
    const gone = 'https://shop.example/p/oak-side-table';
    const d = deps({ [gone]: () => new Response('gone', { status: 404 }) });
    expect(await (await handle(preview(gone), d)).json()).toEqual({ status: 'failed', reason: 'no_data' });
    expect(d.fetch).toHaveBeenCalledTimes(1);
  });

  it('an address we won’t fetch never gives a name', async () => {
    const d = deps({}, { 'inside.example': ['10.0.0.1'] });
    expect(await (await handle(preview('https://inside.example/oak-side-table'), d)).json()).toEqual({ status: 'failed', reason: 'blocked' });
    expect(d.fetch).not.toHaveBeenCalled();
  });

  it('names from addresses', () => {
    const name = (u: string) => nameFromAddress(new URL(u));
    expect(name('https://kavehome.com/fr/fr/p/lampe-de-table-tay-en-ceramique')).toBe('Lampe de table tay en ceramique');
    expect(name('https://www.thechefspress.com/shop/p/3-piece-starter-set')).toBe('3 piece starter set');
    expect(name('https://shop.example/')).toBeNull();
    expect(name('https://shop.example/%E0%A4%A')).toBeNull();
  });

  it('leaves tracking out, keeps cookies to their own host, and follows http on to https', async () => {
    const d = deps({
      'https://shop.example/go?v1=2': () => new Response(null, { status: 302, headers: { Location: 'http://shop.example/bike', 'Set-Cookie': 'country=fr; Path=/' } }),
      'https://shop.example/bike': () => new Response(null, { status: 302, headers: { Location: 'https://other.example/bike' } }),
      'https://other.example/bike': () => html(product),
    });
    expect(((await (await handle(preview('https://shop.example/go?utm_source=x&v1=2&epik=abc#top'), d)).json()) as { status: string }).status).toBe('ok');
    const sent = d.fetch.mock.calls.map(([url, init]) => [url, (init as { headers: Record<string, string> }).headers.Cookie]);
    expect(sent).toEqual([['https://shop.example/go?v1=2', undefined], ['https://shop.example/bike', 'country=fr'], ['https://other.example/bike', undefined]]);
  });
});
