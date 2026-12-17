// Spec 065: one BottomSheet, three presentations by tier: the bottom sheet below 600, a popover
// for menus and a centred card for flows from 600.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useRef, useState } from 'react';
import type { HostInstance } from 'react-native';
import { dismissOverlays } from '../overlays';
import { BottomSheet, SheetFooter } from './BottomSheet';
import { Dialog } from './Dialog';
import { IconButton } from './IconButton';
import { Text } from './Text';

const env = vi.hoisted(() => ({ width: 390, height: 844, os: 'web' }));
vi.mock('react-native', async (actual) => {
  const rn = await actual<typeof import('react-native')>();
  return {
    ...rn,
    useWindowDimensions: () => ({ width: env.width, height: env.height, scale: 2, fontScale: 1 }),
    Platform: new Proxy(rn.Platform, { get: (t, k) => (k === 'OS' ? env.os : Reflect.get(t, k)) }),
  };
});

afterEach(() => {
  cleanup();
  env.width = 390;
  env.height = 844;
  env.os = 'web';
});

const flush = () => act(() => new Promise((r) => setTimeout(r, 10)));

function Menu({ onClose, anchored = true, dirty }: { onClose: () => void; anchored?: boolean; dirty?: boolean }) {
  const button = useRef<HostInstance>(null);
  return (
    <>
      <IconButton ref={button} icon="settings" label="Cooking options" variant="round" expanded onPress={() => undefined} />
      <BottomSheet visible kind="menu" returnFocusRef={anchored ? button : undefined} title="Cooking settings" closeLabel="Close cooking settings" onClose={onClose} dirty={dirty}>
        <Text>Keep the screen on</Text>
      </BottomSheet>
    </>
  );
}

const flow = (onClose: () => void, dirty?: boolean) => (
  <BottomSheet
    visible
    title="Share this recipe"
    closeLabel="Close"
    onClose={onClose}
    dirty={dirty}
    footer={<SheetFooter primary={{ label: 'Copy' }} />}
  >
    <Text>Body</Text>
  </BottomSheet>
);

describe('below 600: the bottom sheet, as today', () => {
  it('has its handle, its scrim and no ✕, for a menu or a flow', async () => {
    render(<Menu onClose={() => undefined} />);
    await flush();
    expect(screen.getByRole('dialog', { name: 'Cooking settings' }).dataset.testid).toBe('sheet');
    cleanup();
    render(flow(() => undefined));
    expect(screen.getAllByRole('button', { name: 'Close' })).toHaveLength(1);
  });
});

describe.each([820, 1180])('at %i wide', (width) => {
  it('opens a menu as a popover under its button: an outside tap closes it', async () => {
    env.width = width;
    const onClose = vi.fn();
    render(<Menu onClose={onClose} />);
    await flush();
    expect(screen.getByRole('dialog', { name: 'Cooking settings' }).dataset.testid).toBe('sheet-popover');
    fireEvent.click(screen.getByRole('button', { name: 'Close cooking settings' }));
    expect(onClose).toHaveBeenCalledOnce();
    // No ✕ in a popover, and the opening button shows it's open.
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Cooking options' }).getAttribute('aria-expanded')).toBe('true');
  });

  it('closes the popover on Escape', async () => {
    env.width = width;
    const onClose = vi.fn();
    render(<Menu onClose={onClose} />);
    await flush();
    fireEvent.keyUp(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('keeps a popover with unsaved changes open on an outside tap', async () => {
    env.width = width;
    const onClose = vi.fn();
    render(<Menu onClose={onClose} dirty />);
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Close cooking settings' }));
    expect(onClose).not.toHaveBeenCalled();
  });

  it('opens a menu with no button to point at as a card', async () => {
    env.width = width;
    render(<Menu onClose={() => undefined} anchored={false} />);
    await flush();
    expect(screen.getByRole('dialog', { name: 'Cooking settings' }).dataset.testid).toBe('sheet-card');
  });

  it('opens a flow as a centred card: the scrim and its ✕ close it', async () => {
    env.width = width;
    const onClose = vi.fn();
    render(flow(onClose));
    await flush();
    const card = screen.getByRole('dialog', { name: 'Share this recipe' });
    expect(card.dataset.testid).toBe('sheet-card');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledOnce();
    fireEvent.click(card.parentElement?.previousElementSibling as Element);
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('keeps a card with unsaved changes open on a scrim tap', async () => {
    env.width = width;
    const onClose = vi.fn();
    render(flow(onClose, true));
    await flush();
    const card = screen.getByRole('dialog', { name: 'Share this recipe' });
    fireEvent.click(card.parentElement?.previousElementSibling as Element);
    expect(onClose).not.toHaveBeenCalled();
  });
});


// FR-004: on the iPad, the card sits in a KeyboardAvoidingView, so it moves up above the keyboard.
it('keeps the card above the keyboard on the iPad', async () => {
  env.width = 820;
  env.os = 'ios';
  render(flow(() => undefined));
  await flush();
  expect(screen.getByTestId('sheet-keyboard').contains(screen.getByRole('dialog', { name: 'Share this recipe' }))).toBe(true);
});

it('spec 095: dismissOverlays closes every open sheet and dialog, unsaved changes or not; closed ones stay out', async () => {
  const sheet = vi.fn();
  const dialog = vi.fn();
  const closed = vi.fn();
  render(
    <>
      {flow(sheet, true)}
      <Dialog visible title="Delete it?" body="Gone for good." confirmLabel="Delete" onConfirm={() => undefined} cancelLabel="Keep" onCancel={dialog} />
      <BottomSheet visible={false} title="Closed" closeLabel="Close" onClose={closed}>
        <Text>Closed</Text>
      </BottomSheet>
    </>,
  );
  await flush();
  act(() => dismissOverlays());
  expect(sheet).toHaveBeenCalledTimes(1);
  expect(dialog).toHaveBeenCalledTimes(1);
  expect(closed).not.toHaveBeenCalled();
});

// Sheet to sheet (BottomSheet README): an option in one sheet shows the next in its place, in the
// same sheet (one Modal: on the iPhone two can't swap), with a back button before its title.
function Chain({ dirty = false }: { dirty?: boolean }) {
  const [open, setOpen] = useState(true);
  const [page, setPage] = useState<'share' | null>(null);
  const close = () => {
    setOpen(false);
    setPage(null);
  };
  return (
    <>
      <IconButton icon="more" label="List menu" variant="soft" onPress={() => setOpen(true)} />
      <BottomSheet
        visible={open}
        kind="menu"
        title="Packing"
        closeLabel="Close"
        onClose={close}
        page={
          page
            ? {
                key: page,
                back: { label: 'Back', onPress: () => setPage(null) },
                node: (
                  <BottomSheet visible title="Share Packing" closeLabel="Close" onClose={close} dirty={dirty}>
                    <Text>Anyone with the link</Text>
                  </BottomSheet>
                ),
              }
            : undefined
        }
      >
        <IconButton icon="share" label="Share" variant="soft" onPress={() => setPage('share')} />
      </BottomSheet>
    </>
  );
}

describe('a sheet opened from a sheet', () => {
  it('takes its place in the same sheet, with a back button to the first', async () => {
    render(<Chain />);
    await flush();
    const sheet = screen.getByTestId('sheet');
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Share' }));
    await flush();
    // The same sheet, its content changed: no second dialog.
    expect(screen.getAllByTestId('sheet')).toHaveLength(1);
    expect(screen.getByTestId('sheet')).toBe(sheet);
    expect(screen.getByText('Share Packing')).toBeTruthy();
    expect(screen.getByText('Anyone with the link')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Share' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await flush();
    expect(screen.getByTestId('sheet')).toBe(sheet);
    expect(screen.getByRole('dialog', { name: 'Packing' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Share' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
  });

  it('closes the whole sheet from the page, and opens again', async () => {
    render(<Chain />);
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Share' }));
    await flush();
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' })[0] as HTMLElement);
    await flush();
    expect(screen.queryByTestId('sheet')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'List menu' }));
    await flush();
    expect(screen.getByRole('dialog', { name: 'Packing' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Share' })).toBeTruthy();
  });

  it('keeps the page up while it has unsaved changes', async () => {
    render(<Chain dirty />);
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Share' }));
    await flush();
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' })[0] as HTMLElement);
    await flush();
    expect(screen.getByText('Share Packing')).toBeTruthy();
  });

  it('shows the page in the card from 600, with its ✕', async () => {
    env.width = 820;
    render(<Chain />);
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Share' }));
    await flush();
    expect(screen.getAllByTestId('sheet-card')).toHaveLength(1);
    expect(screen.getByText('Share Packing')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Back' })).toBeTruthy();
  });
});
