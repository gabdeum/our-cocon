// Spec 103: Menu › Help & feedback (OC-Help) and Write to us (OC-HelpWrite): the rows and links
// (FR-001), Rate Our Cocon (FR-006, SC-003), the founders' row only for founders (FR-005, SC-004),
// Copy app details (FR-007), and the form's states (FR-002, Warnings and errors).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import type { AppDetails } from '@cocon/schemas';
import { render } from '../../test/render';
import { expectAccessible } from '../../test/axe';
import { fakeTracker } from '../../test/fakes';
import { HelpPage, type HelpPageProps } from './HelpPage';
import { HelpWrite, type HelpWriteProps } from './HelpWrite';

vi.mock('expo-router', () => ({ router: { replace: vi.fn(), push: vi.fn(), back: vi.fn(), canGoBack: () => true }, usePathname: () => '/settings/help' }));

afterEach(cleanup);

const APP_STORE = 'https://apps.apple.com/us/app/our-cocon/id6829111831';

function page(over: Partial<HelpPageProps> = {}) {
  const p: HelpPageProps = {
    founders: null,
    appStoreUrl: APP_STORE,
    version: '1.4.0',
    onWrite: vi.fn(),
    onOpenUrl: vi.fn(),
    onAnswer: vi.fn(),
    onCopyDetails: vi.fn(),
    onBack: vi.fn(),
    tracker: fakeTracker(),
    ...over,
  };
  const view = render(<HelpPage {...p} />);
  return { p, view };
}

describe('Help & feedback (FR-001)', () => {
  it('tracks help_opened once, shows the groups with no scope tag, and is accessible', async () => {
    const { p, view } = page();
    expect(screen.getByRole('heading', { name: 'Help & feedback' })).toBeTruthy();
    expect(screen.getByText('Stuck, or got an idea? We read everything.')).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Write to us' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Quick help' })).toBeTruthy();
    expect(screen.queryByText('Just for you')).toBeNull();
    expect(screen.queryByText('Whole family')).toBeNull();
    view.rerender(<HelpPage {...p} />);
    expect(p.tracker.track).toHaveBeenCalledTimes(1);
    expect(p.tracker.track).toHaveBeenCalledWith('help_opened', {});
    // Spec 109 FR-011: the film database's credit.
    expect(screen.getByRole('group', { name: 'About' })).toBeTruthy();
    expect(screen.getByText('This product uses the TMDB API but is not endorsed or certified by TMDB.')).toBeTruthy();
    expect(screen.getByText('Our Cocon uses Trakt but is not endorsed or certified by Trakt.')).toBeTruthy();
    await expectAccessible(view.container);
  });

  it('each Write to us row opens the form with its topic', () => {
    const { p } = page();
    fireEvent.click(screen.getByRole('link', { name: /^Report a problem/ }));
    fireEvent.click(screen.getByRole('link', { name: /^Share an idea/ }));
    fireEvent.click(screen.getByRole('link', { name: /^Ask a question/ }));
    expect(vi.mocked(p.onWrite).mock.calls.map((c) => c[0])).toEqual(['problem', 'idea', 'question']);
  });

  it('Quick help opens the support page\'s sections in the browser, tracked', () => {
    const { p } = page();
    fireEvent.click(screen.getByRole('button', { name: /^Link your AI assistant/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Common questions/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Your information/ }));
    expect(vi.mocked(p.onOpenUrl).mock.calls.map((c) => c[0])).toEqual([
      'https://ourcocon.com/support#connect',
      'https://ourcocon.com/support#faq',
      'https://ourcocon.com/support#data',
    ]);
    expect(p.tracker.track).toHaveBeenCalledWith('help_link_opened', { link: 'faq' });
  });

  it('SC-003: Rate Our Cocon opens the App Store\'s review page; hidden without the App Store URL', () => {
    const { p } = page();
    fireEvent.click(screen.getByRole('button', { name: /^Rate Our Cocon/ }));
    expect(p.onOpenUrl).toHaveBeenLastCalledWith(`${APP_STORE}?action=write-review`);
    expect(p.tracker.track).toHaveBeenLastCalledWith('help_link_opened', { link: 'rate' });
    cleanup();
    page({ appStoreUrl: undefined });
    expect(screen.queryByText('Rate Our Cocon')).toBeNull();
    expect(screen.queryByText('Opens the App Store’s review page.')).toBeNull();
  });

  it('FR-007: the footer shows the version and copies the app details', () => {
    const { p } = page();
    expect(screen.getByText('Our Cocon 1.4.0')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Copy app details' }));
    expect(p.onCopyDetails).toHaveBeenCalled();
  });
});

describe('Founders\' circle row (FR-005)', () => {
  it('SC-004: hidden for a household that isn\'t a founder', () => {
    page({ founders: null });
    expect(screen.queryByRole('region', { name: 'Founders’ circle' })).toBeNull();
    expect(screen.queryByText(/Next check-in/)).toBeNull();
  });

  it('a founder sees the next check-in, with Answer now only while one is open', () => {
    const { p } = page({ founders: { days: 4, openInstanceId: null } });
    expect(screen.getByRole('region', { name: 'Founders’ circle' })).toBeTruthy();
    expect(screen.getByText('Next check-in in 4 days')).toBeTruthy();
    expect(screen.getByText('2 minutes · adds a free month')).toBeTruthy();
    expect(screen.getByText('Only shown to founder families.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Answer now' })).toBeNull();
    cleanup();
    const open = page({ founders: { days: 0, openInstanceId: 'inst-1' }, onAnswer: p.onAnswer });
    expect(screen.getByText('Next check-in today')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Answer now' }));
    expect(open.p.onAnswer).toHaveBeenCalledWith('inst-1');
  });

  it('paused check-ins: no date, "Your family is a founder"', () => {
    page({ founders: { days: null, openInstanceId: null } });
    expect(screen.getByText('Your family is a founder')).toBeTruthy();
  });
});

const details: AppDetails = { version: '1.4.0', platform: 'ios', os: 'iOS 18.2', device: 'iPhone 15', language: 'en' };

function form(over: Partial<HelpWriteProps> = {}) {
  const p: HelpWriteProps = {
    initialTopic: 'problem',
    email: 'gabriel@example.com',
    details,
    send: vi.fn().mockResolvedValue('sent'),
    onClose: vi.fn(),
    tracker: fakeTracker(),
    ...over,
  };
  const view = render(<HelpWrite {...p} />);
  return { p, view };
}
const box = () => screen.getByRole('textbox');
const send = () => screen.getByRole('button', { name: 'Send' });
const flush = () => act(async () => undefined);

describe('Write to us (FR-002)', () => {
  it('opens on the row\'s topic, labels the message per topic, and says who we reply to', async () => {
    const { view } = form({ initialTopic: 'idea' });
    expect(screen.getByRole('heading', { name: 'Write to us' })).toBeTruthy();
    expect(screen.getByLabelText('What’s your idea?')).toBeTruthy();
    expect(screen.queryByText('Tell us what you tapped and what you expected.')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'A problem' }));
    expect(screen.getByLabelText('What happened?')).toBeTruthy();
    expect(screen.getByText('Tell us what you tapped and what you expected.')).toBeTruthy();
    expect(screen.getByText('We’ll reply to gabriel@example.com within two working days.')).toBeTruthy();
    await expectAccessible(view.container);
  });

  it('empty: Send is disabled', () => {
    const { p } = form();
    expect(send().getAttribute('aria-disabled') === 'true' || send().hasAttribute('disabled')).toBe(true);
    fireEvent.change(box(), { target: { value: '   ' } });
    fireEvent.click(send());
    expect(p.send).not.toHaveBeenCalled();
  });

  it('sent: the topic, the trimmed message and the details go; the sheet closes; a toast thanks them', async () => {
    const { p } = form();
    fireEvent.change(box(), { target: { value: '  The timer stopped.  ' } });
    fireEvent.click(send());
    await flush();
    expect(p.send).toHaveBeenCalledWith({ topic: 'problem', message: 'The timer stopped.', appDetails: details });
    expect(p.onClose).toHaveBeenCalled();
    expect(p.tracker.track).toHaveBeenCalledWith('help_message_sent', { topic: 'problem', app_details: true });
    expect(screen.getByText("Thanks! We'll get back to you within two working days.")).toBeTruthy();
  });

  it('"Include app details" off: no details are sent', async () => {
    const { p } = form({ initialTopic: 'question' });
    fireEvent.click(screen.getByRole('switch', { name: /Include app details/ }));
    fireEvent.change(box(), { target: { value: 'How do I invite James?' } });
    fireEvent.click(send());
    await flush();
    expect(p.send).toHaveBeenCalledWith({ topic: 'question', message: 'How do I invite James?', appDetails: undefined });
    expect(p.tracker.track).toHaveBeenCalledWith('help_message_sent', { topic: 'question', app_details: false });
  });

  it('failed: a toast says so and the text stays', async () => {
    const { p } = form({ send: vi.fn().mockResolvedValue('failed') });
    fireEvent.change(box(), { target: { value: 'It crashed' } });
    fireEvent.click(send());
    await flush();
    expect(screen.getByText("Couldn't send. Check your connection and try again.")).toBeTruthy();
    expect((box() as HTMLTextAreaElement).value).toBe('It crashed');
    expect(p.onClose).not.toHaveBeenCalled();
    expect(p.tracker.track).not.toHaveBeenCalled();
  });

  it('rate limited: the limit\'s message, the text stays', async () => {
    form({ send: vi.fn().mockResolvedValue('limited') });
    fireEvent.change(box(), { target: { value: 'Again' } });
    fireEvent.click(send());
    await flush();
    expect(screen.getByText("You've sent a few messages already. Try again in an hour.")).toBeTruthy();
    expect((box() as HTMLTextAreaElement).value).toBe('Again');
  });

  it('Cancel closes without sending', () => {
    const { p } = form();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(p.onClose).toHaveBeenCalled();
    expect(p.send).not.toHaveBeenCalled();
  });
});
