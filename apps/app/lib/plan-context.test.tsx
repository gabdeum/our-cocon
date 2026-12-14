// Spec 095 FR-014: a write the database refuses for a read-only family opens the paywall (iPhone and
// web), once, and not again while it's open; the screen's "couldn't save" toast stays quiet.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { BottomSheet, Text, ToastProvider } from '@cocon/ui';
import { noteReadOnly } from './read-only';
import { useToast } from './toast';

const push = vi.fn();
let pathname = '/groceries';
vi.mock('expo-router', () => ({ router: { push: (href: string) => push(href) }, usePathname: () => pathname }));
vi.mock('./plan', () => ({ usePlan: () => ({ data: undefined }) }));

const { PaywallGate } = await import('./plan-context');

afterEach(() => {
  cleanup();
  push.mockReset();
  pathname = '/groceries';
});

function FailingSave() {
  const toast = useToast();
  return <button onClick={() => toast.show({ text: "Couldn't save. Try again.", tone: 'warn' })}>save</button>;
}

describe('PaywallGate', () => {
  it('opens the Plan sheet when a write is refused, and drops the failure toast', () => {
    render(
      <ToastProvider>
        <PaywallGate />
        <FailingSave />
      </ToastProvider>,
    );
    act(() => noteReadOnly());
    expect(push).toHaveBeenCalledWith('/plan?source=blocked_write');
    act(() => screen.getByText('save').click());
    expect(screen.queryByText("Couldn't save. Try again.")).toBeNull();
  });

  it('closes the sheet the save came from, so the Plan sheet is not behind it', () => {
    const onClose = vi.fn();
    render(
      <ToastProvider>
        <PaywallGate />
        <BottomSheet visible dirty title="Add to the list" closeLabel="Close" onClose={onClose}>
          <Text>Leeks</Text>
        </BottomSheet>
      </ToastProvider>,
    );
    act(() => noteReadOnly());
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledWith('/plan?source=blocked_write');
  });

  it('not again from the Plan sheet or page itself (spec 102)', () => {
    for (const at of ['/plan', '/settings/plan']) {
      pathname = at;
      const view = render(<PaywallGate />);
      act(() => noteReadOnly());
      view.unmount();
    }
    expect(push).not.toHaveBeenCalled();
  });
});
