import { MEMBER_COLORS, type MemberColor } from '@cocon/schemas';
import type { SwatchOption } from '@cocon/ui';
import type { Member } from '../../lib/session';
import { strings } from '../../strings';

const f = strings.settings.family;

/**
 * The 8 swatches for `target` (null: someone being added): taken by anyone else, the picked one,
 * or free. The Add sheet lists free ones first (OC-SettingsFamily › Add without app). Shared by
 * Family (members without the app) and Your account (my color, spec 100).
 */
export function swatches(members: readonly Member[], initials: Map<string, string>, target: Member | null, picked: MemberColor, mine: boolean, freeFirst = false): SwatchOption[] {
  const options = MEMBER_COLORS.map((color): SwatchOption => {
    const name = f.colorNames[color];
    const holder = members.find((m) => m.color === color && m.id !== target?.id);
    if (color === picked) return { color, state: 'selected', initial: target ? initials.get(target.id) : undefined, accessibilityLabel: mine ? f.swatchMine(name) : f.swatchPicked(name) };
    if (holder) return { color, state: 'taken', initial: initials.get(holder.id), accessibilityLabel: f.swatchTaken(name) };
    return { color, state: 'free', accessibilityLabel: f.swatchFree(name) };
  });
  return freeFirst ? [...options.filter((o) => o.state !== 'taken'), ...options.filter((o) => o.state === 'taken')] : options;
}
