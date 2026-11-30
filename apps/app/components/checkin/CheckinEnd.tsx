import { Button, CheckinOutcome, FormScreen } from '@cocon/ui';
import { strings } from '../../strings';

const k = strings.checkin;

/**
 * OC-CheckinDone (spec 082 FR-013): the check, "Thanks, that really helps", the "+1 month free" card
 * (its date line waits for the entitlements spec, Q10), the next check-in, and "Back to home".
 */
export function CheckinDone({ onHome }: { onHome: () => void }) {
  return (
    <FormScreen bar={null} card onDismiss={onHome} footer={<Button label={k.backHome} block onPress={onHome} />}>
      <CheckinOutcome tone="done" iconLabel={k.done} title={k.doneTitle} body={k.doneBody} reward={{ title: k.reward }} footnote={k.nextCheckin} />
    </FormScreen>
  );
}

/** Spec 082 § Warnings and errors: an expired (or skipped) check-in, or one that couldn't load. */
export function CheckinClosed({ onHome, text = k.closed }: { onHome: () => void; text?: string }) {
  return (
    <FormScreen bar={null} card onDismiss={onHome} footer={<Button label={k.backHome} block onPress={onHome} />}>
      <CheckinOutcome tone="closed" body={text} />
    </FormScreen>
  );
}
