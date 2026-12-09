// Spec 095 FR-012 and Warnings and errors: the paywall on the iPhone (price, Subscribe, Restore,
// Apple's terms) and on the web (the iPhone app instead), with what each purchase outcome says.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { render } from '../../test/render';
import { expectAccessible } from '../../test/axe';
import { Paywall, type PaywallProps } from './Paywall';

afterEach(cleanup);

function setup(over: Partial<PaywallProps> = {}) {
  const props: PaywallProps = {
    canBuy: true,
    price: '$2.99',
    onSubscribe: vi.fn().mockResolvedValue('subscribed'),
    onRestore: vi.fn().mockResolvedValue('found'),
    openUrl: vi.fn(),
    onClose: vi.fn(),
    ...over,
  };
  const view = render(<Paywall {...props} />);
  return { props, view };
}
const flush = () => act(async () => undefined);

describe('Paywall', () => {
  it("shows the benefits, the App Store's price for the whole family, and Apple's terms", async () => {
    const { props, view } = setup();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Keep your Cocon going');
    for (const text of ['Everyone in your family, on every device', 'Family plans, reminders, recipes and groceries', 'Your AI assistants keep helping', '$2.99', 'per month for the whole family']) {
      expect(screen.getByText(text)).toBeTruthy();
    }
    expect(screen.getByText(/Payment is charged to your Apple Account when you confirm/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Terms of Use' }));
    fireEvent.click(screen.getByRole('button', { name: 'Privacy Policy' }));
    expect(props.openUrl).toHaveBeenCalledWith('https://ourcocon.com/terms');
    expect(props.openUrl).toHaveBeenCalledWith('https://ourcocon.com/privacy');
    await expectAccessible(view.container);
  });

  it('US2: Subscribe buys, thanks and closes', async () => {
    const { props } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Subscribe' }));
    await flush();
    expect(props.onSubscribe).toHaveBeenCalledOnce();
    expect(screen.getByText("You're subscribed. Thank you!")).toBeTruthy();
    expect(props.onClose).toHaveBeenCalled();
  });

  it('when this Apple Account already pays for another Cocon: says so when we know, hints at it when Apple says nothing', async () => {
    const onSubscribe = vi.fn().mockResolvedValueOnce('otherAccount').mockResolvedValueOnce('noPurchase');
    setup({ onSubscribe });
    fireEvent.click(screen.getByRole('button', { name: 'Subscribe' }));
    await flush();
    expect(screen.getByText('This Apple Account already pays for another Cocon. Sign in to that Cocon, or subscribe with a different Apple Account.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Subscribe' }));
    await flush();
    expect(screen.getByText(/Apple didn't finish the purchase\. .* If this Apple Account already pays for another Cocon/)).toBeTruthy();
  });

  it('says nothing when cancelled in Apple’s sheet, and what to do when it failed or is not confirmed yet', async () => {
    const onSubscribe = vi.fn().mockResolvedValueOnce('cancelled').mockResolvedValueOnce('failed').mockResolvedValueOnce('unverified');
    const { props } = setup({ onSubscribe });
    fireEvent.click(screen.getByRole('button', { name: 'Subscribe' }));
    await flush();
    expect(screen.queryByRole('status')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Subscribe' }));
    await flush();
    expect(screen.getByText("The purchase didn't go through. You haven't been charged.")).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Subscribe' }));
    await flush();
    expect(screen.getByText("Your purchase went through, but we couldn't confirm it yet. In a minute, tap Restore purchases in Menu › Plan.")).toBeTruthy();
    // The paywall closes first, so the message isn't hidden under it; a cancel leaves it open.
    expect(props.onClose).toHaveBeenCalledTimes(2);
  });

  it("waits while our server checks the purchase, never over Apple's sheet", async () => {
    let checking: () => void = () => undefined;
    let finish: (v: 'subscribed') => void = () => undefined;
    const onSubscribe = vi.fn((onChecking: () => void) => {
      checking = onChecking;
      return new Promise<'subscribed'>((resolve) => (finish = resolve));
    });
    setup({ onSubscribe });
    fireEvent.click(screen.getByRole('button', { name: 'Subscribe' }));
    await flush();
    // Apple's sheet is up: nothing of ours over it.
    expect(screen.queryByRole('progressbar')).toBeNull();
    await act(async () => checking());
    expect(screen.getByRole('progressbar', { name: 'Setting up your subscription…' })).toBeTruthy();
    expect(screen.getByText('This can take a few seconds. Keep the app open.')).toBeTruthy();
    await act(async () => finish('subscribed'));
    expect(screen.queryByRole('progressbar')).toBeNull();
  });

  it('says it is looking while our server checks a restored purchase', async () => {
    setup({ onRestore: vi.fn((onChecking: () => void) => (onChecking(), new Promise<'found'>(() => undefined))) });
    fireEvent.click(screen.getByRole('button', { name: 'Restore purchases' }));
    await flush();
    expect(screen.getByRole('progressbar', { name: 'Looking for your subscription…' })).toBeTruthy();
  });

  it("US3: Restore purchases finds the subscription, says there is none, or that it is another account's", async () => {
    const onRestore = vi.fn().mockResolvedValueOnce('none').mockResolvedValueOnce('otherAccount').mockResolvedValueOnce('found');
    const { props } = setup({ onRestore });
    fireEvent.click(screen.getByRole('button', { name: 'Restore purchases' }));
    await flush();
    expect(screen.getByText('No subscription found for this Apple Account.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Restore purchases' }));
    await flush();
    expect(screen.getByText('This Apple Account already pays for another Cocon. Sign in to that Cocon, or subscribe with a different Apple Account.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Restore purchases' }));
    await flush();
    expect(screen.getByText('Your subscription is back.')).toBeTruthy();
    // Each answer closes the paywall first, so it isn't hidden under it.
    expect(props.onClose).toHaveBeenCalledTimes(3);
  });

  it('waits for the price before Subscribe can be pressed', () => {
    setup({ price: null });
    expect(screen.getByText('Loading the price…')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Subscribe' }).getAttribute('aria-disabled')).toBe('true');
  });

  it('on the web: the benefits, then the iPhone app instead of a price', () => {
    const { props } = setup({ canBuy: false, appStoreUrl: 'https://apps.apple.com/app/id1' });
    expect(screen.getByText('Subscribe from the iPhone app')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Subscribe' })).toBeNull();
    expect(screen.queryByText('$2.99')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Get the iPhone app' }));
    expect(props.openUrl).toHaveBeenCalledWith('https://apps.apple.com/app/id1');
  });

  it('on the web without the App Store link yet, no link', () => {
    setup({ canBuy: false });
    expect(screen.queryByRole('button', { name: 'Get the iPhone app' })).toBeNull();
  });
});
