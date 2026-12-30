import type { ShareDuration } from '@cocon/schemas';
import { Pill, PillRow } from '@cocon/ui';
import { strings } from '../../strings';

const DURATIONS: readonly ShareDuration[] = ['1h', 'today', 'week', 'none'];

/** How long a share link works (specs 072, 106). */
export function DurationPills({ value, disabled, onChange }: { value: ShareDuration; disabled?: boolean; onChange: (duration: ShareDuration) => void }) {
  return (
    <PillRow>
      {DURATIONS.map((d) => (
        <Pill key={d} label={strings.groceryShare.durations[d]} selected={value === d} disabled={disabled} onPress={() => onChange(d)} />
      ))}
    </PillRow>
  );
}
