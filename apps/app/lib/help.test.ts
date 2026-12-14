import { describe, expect, it, vi } from 'vitest';
import { CheckinStatus, daysUntil, HELP_LINKS, loadCheckinStatus, reviewUrl, sendHelpMessage } from './help';

// Spec 103: Help & feedback's links, sending through the `contact` function and the founders' row.
describe('help (spec 103)', () => {
  it('SC-003: the review page of the App Store listing', () => {
    expect(reviewUrl('https://apps.apple.com/us/app/our-cocon/id6829111831')).toBe('https://apps.apple.com/us/app/our-cocon/id6829111831?action=write-review');
    expect(reviewUrl('https://apps.apple.com/app/id6829111831?l=fr')).toBe('https://apps.apple.com/app/id6829111831?l=fr&action=write-review');
    expect(HELP_LINKS).toEqual({ connect: 'https://ourcocon.com/support#connect', faq: 'https://ourcocon.com/support#faq', data: 'https://ourcocon.com/support#data' });
  });

  it('sends the message to the contact function, with no address', async () => {
    const invoke = vi.fn().mockResolvedValue({ data: { ok: true }, error: null });
    expect(await sendHelpMessage({ functions: { invoke } } as never, { topic: 'idea', message: ' Hi ' })).toBe('sent');
    expect(invoke).toHaveBeenCalledWith('contact', { body: { topic: 'idea', message: 'Hi' } });
  });

  it('tells the limit (429) from any other failure', async () => {
    const answer = (error: unknown) => ({ functions: { invoke: vi.fn().mockResolvedValue({ data: null, error }) } }) as never;
    expect(await sendHelpMessage(answer({ context: { status: 429 } }), { topic: 'idea', message: 'Hi' })).toBe('limited');
    // supabase-js's FunctionsHttpError carries the Response as `context`.
    expect(await sendHelpMessage(answer(Object.assign(new Error('Edge Function returned a non-2xx status code'), { context: new Response('{}', { status: 429 }) })), { topic: 'idea', message: 'Hi' })).toBe('limited');
    expect(await sendHelpMessage(answer({ context: { status: 502 } }), { topic: 'idea', message: 'Hi' })).toBe('failed');
    expect(await sendHelpMessage(answer(new Error('offline')), { topic: 'idea', message: 'Hi' })).toBe('failed');
    const throwing = { functions: { invoke: vi.fn().mockRejectedValue(new Error('offline')) } } as never;
    expect(await sendHelpMessage(throwing, { topic: 'idea', message: 'Hi' })).toBe('failed');
    // A detail the schema refuses (a device name over 100 characters) fails without sending.
    const invoke = vi.fn();
    const long = { version: '1', platform: 'ios', os: 'iOS 18', device: 'x'.repeat(101), language: 'en' };
    expect(await sendHelpMessage({ functions: { invoke } } as never, { topic: 'idea', message: 'Hi', appDetails: long })).toBe('failed');
    expect(invoke).not.toHaveBeenCalled();
  });

  it('reads my_checkin_status: null for a household that isn\'t a founder', async () => {
    const rpc = (data: unknown) => ({ rpc: vi.fn().mockResolvedValue({ data, error: null }) }) as never;
    expect(await loadCheckinStatus(rpc(null))).toBeNull();
    const status = { today: '2026-12-14', next_on: '2026-12-18', open_instance_id: null };
    expect(await loadCheckinStatus(rpc(status))).toEqual(status);
    expect(CheckinStatus.safeParse({ today: 'soon', next_on: null, open_instance_id: null }).success).toBe(false);
  });

  it('counts whole days between home dates, across a DST change', () => {
    expect(daysUntil('2026-12-14', '2026-12-18')).toBe(4);
    expect(daysUntil('2027-03-27', '2027-04-02')).toBe(6);
    expect(daysUntil('2026-12-14', '2026-12-14')).toBe(0);
  });
});
