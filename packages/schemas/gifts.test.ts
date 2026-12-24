import { describe, expect, it } from 'vitest';
import {
  chipInChoices,
  chipInOther,
  giftCase,
  GiftGuestWrite,
  CHIP_IN_ORDER,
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

  it('the picker lists every app once, Custom first', () => {
    expect([...CHIP_IN_ORDER].sort()).toEqual([...ChipInApp.options].sort());
    expect(CHIP_IN_ORDER[0]).toBe('other');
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
  it('defaults: list, Surprise on, open, chip-in on but not effective without a way', () => {
    const s = giftListSettings({});
    expect(s).toEqual({ gift_mode: true, event_date: null, layout: 'list', surprise: true, chip_in: true, ways: [], delivery: {}, closed_at: null });
    expect(chipInEffective(s)).toBe(false);
    expect(chipInEffective({ ...s, ways: [{ id, app: 'paypal', value: 'ourcocon' }] })).toBe(true);
  });

  it('keeps the good fields when one is bad', () => {
    const s = giftListSettings({ layout: 'grid', surprise: false, event_date: '2027-01-10', ways: [{ id, app: 'paypal', value: 'ourcocon' }, { app: 'nope' }, { id, app: 'paypal', value: 'bad name' }] });
    expect(s.layout).toBe('list');
    expect(s.surprise).toBe(false);
    expect(s.event_date).toBe('2027-01-10');
    expect(s.ways).toEqual([{ id, app: 'paypal', value: 'ourcocon' }]);
    expect(giftListSettings(null).layout).toBe('list');
    expect(giftListSettings({ layout: 'boxes' }).layout).toBe('boxes');
  });

  it('a closed list keeps when it was closed', () => {
    expect(giftListSettings({ closed_at: '2026-12-18T10:00:00.000Z' }).closed_at).toBe('2026-12-18T10:00:00.000Z');
    expect(giftListSettings({ closed_at: 'soon' }).closed_at).toBeNull();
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

describe('the guest page (spec 108)', () => {
  it('gives each gift its case (FR-003)', () => {
    expect([giftCase(false, true), giftCase(true, true), giftCase(true, false), giftCase(false, false)]).toEqual([1, 2, 3, 4]);
  });

  it('offers 25%, 50% and Full in whole units (FR-005)', () => {
    expect(chipInChoices(12900, 0, 'USD')).toEqual([
      { share: '25', cents: 3200 },
      { share: '50', cents: 6500 },
      { share: 'full', cents: 12900 },
    ]);
    expect(chipInChoices(1000, 0, 'JPY')).toEqual([
      { share: '25', cents: 250 },
      { share: '50', cents: 500 },
      { share: 'full', cents: 1000 },
    ]);
  });

  it('caps at what’s left and never offers a pill twice', () => {
    expect(chipInChoices(18000, 4500, 'USD')).toEqual([
      { share: '25', cents: 4500 },
      { share: '50', cents: 9000 },
      { share: 'full', cents: 13500 },
    ]);
    expect(chipInChoices(18000, 12000, 'USD')).toEqual([
      { share: '25', cents: 4500 },
      { share: 'full', cents: 6000 },
    ]);
    expect(chipInChoices(18000, 18000, 'USD')).toEqual([]);
    expect(chipInChoices(null, 0, 'USD')).toEqual([]);
  });

  it('reads Other in money or percent, capped at what’s left', () => {
    expect(chipInOther('20', 'money', 12900, 0, 'USD')).toBe(2000);
    expect(chipInOther('20.50', 'money', 12900, 0, 'USD')).toBe(2050);
    expect(chipInOther('10', 'percent', 12900, 0, 'USD')).toBe(1300);
    expect(chipInOther('500', 'money', 18000, 4500, 'USD')).toBe(13500);
    expect(chipInOther('100', 'percent', 18000, 4500, 'USD')).toBe(13500);
    expect(chipInOther('', 'money', 12900, 0, 'USD')).toBeNull();
    expect(chipInOther('0', 'percent', 12900, 0, 'USD')).toBeNull();
    expect(chipInOther('abc', 'money', 12900, 0, 'USD')).toBeNull();
    expect(chipInOther('25', 'money', null, 0, 'USD')).toBe(2500);
    expect(chipInOther('25', 'percent', null, 0, 'USD')).toBeNull();
  });

  it('checks a guest’s write before the endpoint does anything with it', () => {
    const gift = '44444444-4444-4444-8444-444444444444';
    expect(GiftGuestWrite.safeParse({ op: 'claim', gift }).success).toBe(true);
    expect(GiftGuestWrite.safeParse({ op: 'chip_in', gift, amount_cents: 3200, currency: 'USD', app: 'venmo', share: '25' }).success).toBe(true);
    expect(GiftGuestWrite.safeParse({ op: 'chip_in', gift, amount_cents: 0, currency: 'USD', app: 'venmo', share: '25' }).success).toBe(false);
    expect(GiftGuestWrite.safeParse({ op: 'tell', gift, chip_in: null, name: 'x'.repeat(61), contact: '', tracking: '', message: '' }).success).toBe(false);
  });
});
