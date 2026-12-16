import { describe, expect, it } from 'vitest';
import {
  CHIP_IN_APPS,
  CHIP_IN_GROUPS,
  ChipInApp,
  chipInEffective,
  chipInLink,
  chipInValue,
  formatPrice,
  giftListSettings,
  parsePrice,
  shopUrl,
} from './gifts';

const id = '7f6c2d0e-2a7b-4c3e-9a51-0d6f7a1b2c3d';
const options = { amount: 32, currency: 'USD', note: 'For James’s 1st birthday: Board books' };

describe('chipInLink (spec 107 SC-004)', () => {
  it('PayPal opens PayPal.Me with the amount and currency', () => {
    expect(chipInLink({ app: 'paypal', value: 'ourcocon' }, options)).toBe('https://paypal.me/ourcocon/32USD');
    expect(chipInLink({ app: 'paypal', value: 'ourcocon' }, { ...options, amount: 32.5, currency: 'EUR' })).toBe('https://paypal.me/ourcocon/32.50EUR');
  });

  it('Venmo opens a payment with the amount and the note', () => {
    expect(chipInLink({ app: 'venmo', value: 'gabriel-and-eva' }, options)).toBe(
      'https://venmo.com/gabriel-and-eva?txn=pay&amount=32&note=For%20James%E2%80%99s%201st%20birthday%3A%20Board%20books',
    );
  });

  it('pay-link apps open the family’s link as it is', () => {
    expect(chipInLink({ app: 'revolut', value: 'https://revolut.me/gabriel' }, options)).toBe('https://revolut.me/gabriel');
    expect(chipInLink({ app: 'lydia', value: 'https://lydia-app.com/collect/abc' }, options)).toBe('https://lydia-app.com/collect/abc');
    expect(chipInLink({ app: 'mercado_pago', value: 'https://link.mercadopago.com.mx/gabriel' }, options)).toBe('https://link.mercadopago.com.mx/gabriel');
    expect(chipInLink({ app: 'other', value: 'https://pay.example.com/me' }, options)).toBe('https://pay.example.com/me');
  });

  it('copy apps have no link', () => {
    expect(chipInLink({ app: 'wero', value: '+33 6 12 34 56 78' }, options)).toBeNull();
    expect(chipInLink({ app: 'bizum', value: '+34 612 345 678' }, options)).toBeNull();
    expect(chipInLink({ app: 'zelle', value: 'eva@example.com' }, options)).toBeNull();
  });

  it('a value that doesn’t check out builds no link', () => {
    expect(chipInLink({ app: 'paypal', value: 'not a name!' }, options)).toBeNull();
    expect(chipInLink({ app: 'other', value: 'javascript:alert(1)' }, options)).toBeNull();
    expect(chipInLink({ app: 'revolut', value: 'https://evil.example/revolut.me' }, options)).toBeNull();
  });

  it('every app has a kind and a group', () => {
    const grouped = CHIP_IN_GROUPS.flatMap((g) => g.apps.map((a) => [a, g.kind] as const));
    expect(grouped.map(([a]) => a).sort()).toEqual([...ChipInApp.options].sort());
    for (const [app, kind] of grouped) expect(CHIP_IN_APPS[app].kind).toBe(kind);
  });
});

describe('chipInValue (FR-008)', () => {
  it('takes a username, an @name or a pasted profile link', () => {
    expect(chipInValue('paypal', ' ourcocon ')).toEqual({ value: 'ourcocon' });
    expect(chipInValue('paypal', 'https://paypal.me/ourcocon')).toEqual({ value: 'ourcocon' });
    expect(chipInValue('venmo', '@gabriel-and-eva')).toEqual({ value: 'gabriel-and-eva' });
    expect(chipInValue('venmo', 'two words')).toEqual({ error: 'username' });
    expect(chipInValue('paypal', 'x'.repeat(41))).toEqual({ error: 'username' });
  });

  it('links are https, Revolut on revolut.me', () => {
    expect(chipInValue('revolut', 'revolut.me/gabriel')).toEqual({ value: 'https://revolut.me/gabriel' });
    expect(chipInValue('revolut', 'https://example.com/gabriel')).toEqual({ error: 'link' });
    expect(chipInValue('other', 'http://pay.example.com')).toEqual({ error: 'link' });
    expect(chipInValue('lydia', 'https://user:pw@lydia-app.com/x')).toEqual({ error: 'link' });
  });

  it('phones and emails by their format', () => {
    expect(chipInValue('bizum', '+34 612 345 678')).toEqual({ value: '+34 612 345 678' });
    expect(chipInValue('bizum', 'eva@example.com')).toEqual({ error: 'phone' });
    expect(chipInValue('zelle', 'eva@example.com')).toEqual({ value: 'eva@example.com' });
    expect(chipInValue('wero', '12')).toEqual({ error: 'phone_or_email' });
    expect(chipInValue('wero', '  ')).toEqual({ error: 'empty' });
  });
});

describe('giftListSettings (FR-002)', () => {
  it('defaults: boxes, Surprise on, chip-in on but not effective without a way', () => {
    const s = giftListSettings({});
    expect(s).toEqual({ event_date: null, layout: 'boxes', surprise: true, chip_in: true, ways: [], delivery: {} });
    expect(chipInEffective(s)).toBe(false);
    expect(chipInEffective({ ...s, ways: [{ id, app: 'paypal', value: 'ourcocon' }] })).toBe(true);
  });

  it('keeps the good fields when one is bad', () => {
    const s = giftListSettings({ layout: 'grid', surprise: false, event_date: '2027-01-10', ways: [{ id, app: 'paypal', value: 'ourcocon' }, { app: 'nope' }, { id, app: 'paypal', value: 'bad name' }] });
    expect(s.layout).toBe('boxes');
    expect(s.surprise).toBe(false);
    expect(s.event_date).toBe('2027-01-10');
    expect(s.ways).toEqual([{ id, app: 'paypal', value: 'ourcocon' }]);
    expect(giftListSettings(null).layout).toBe('boxes');
  });
});

describe('prices and links', () => {
  it('reads a price as typed', () => {
    expect(parsePrice('129', 'USD')).toBe(12900);
    expect(parsePrice('$129.00', 'USD')).toBe(12900);
    expect(parsePrice('1 299,50 €', 'EUR')).toBe(129950);
    expect(parsePrice('1,299.5', 'USD')).toBe(129950);
    expect(parsePrice('2500', 'JPY')).toBe(2500);
    expect(parsePrice('', 'USD')).toBeNull();
    expect(parsePrice('cheap', 'USD')).toBe('invalid');
  });

  it('shows a price in the reader’s language', () => {
    expect(formatPrice(12900, 'USD', 'en-US')).toBe('$129');
    expect(formatPrice(12950, 'USD', 'en-US')).toBe('$129.50');
    expect(formatPrice(2500, 'JPY', 'en-US')).toBe('¥2,500');
  });

  it('shop links are https', () => {
    expect(shopUrl('lepetitatelier.com/products/balance-bike')).toBe('https://lepetitatelier.com/products/balance-bike');
    expect(shopUrl('http://shop.example/x')).toBeNull();
    expect(shopUrl('not a link')).toBeNull();
    expect(shopUrl('localhost')).toBeNull();
  });
});
