import { useMemo } from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { create } from 'qrcode';
import { theme } from '../theme';

export interface InviteQrProps {
  /** The invite link the code opens. */
  value: string;
  /** What a screen reader says: "QR code to scan in person". */
  label: string;
  size?: number;
}

/** One path for every dark module, so the code is a single SVG shape. */
function modulesPath(value: string) {
  const { modules } = create(value, { errorCorrectionLevel: 'M' });
  const n = modules.size;
  let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (modules.get(y, x)) d += `M${x} ${y}h1v1h-1z`;
  return { d, n };
}

/**
 * The invite link as a QR code to scan in person (InviteQr README; OC-Onboarding-Invite, spec 086):
 * `ink` on `surface-card`, 148 by default, with an 8 px margin so phones read it on any background.
 */
export function InviteQr({ value, label, size = 148 }: InviteQrProps) {
  const { d, n } = useMemo(() => modulesPath(value), [value]);
  return (
    <View role="img" aria-label={label} className="self-center rounded-md bg-surface-card p-8">
      <Svg width={size} height={size} viewBox={`0 0 ${n} ${n}`} aria-hidden>
        <Path d={d} fill={theme.color.ink} />
      </Svg>
    </View>
  );
}
