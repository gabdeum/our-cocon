import { View } from 'react-native';
import { brandShapes, iconShapes, LogoMonoShape, LogoShape, type BrandName, type IconName } from '../icons.generated';
import { useThemeColors } from '../ThemeProvider';
import { theme, type ColorName } from '../theme';

export type { BrandName, IconName };

const sizes = { sm: theme.size.iconSm, md: theme.size.iconMd } as const;

export interface IconProps {
  name: IconName;
  /** sm 20 (buttons, pills, callouts) · md 24 (tab bar, stat tiles) · or a px size from a README. */
  size?: keyof typeof sizes | number;
  color?: ColorName;
}

/** A design-system icon (design/system/assets/Icons). Decorative: label the control around it. */
export function Icon({ name, size = 'sm', color = 'ink' }: IconProps) {
  const colors = useThemeColors();
  const px = typeof size === 'number' ? size : sizes[size];
  const Shape = iconShapes[name];
  return (
    <View aria-hidden style={{ width: px, height: px }}>
      <Shape size={px} color={colors[color]} />
    </View>
  );
}

/** The Our Cocon mark (Logos/README.md): olive and honey, or one colour (e.g. on-olive on an olive fill). */
export function Logo({ size = 34, color }: { size?: number; color?: ColorName }) {
  const colors = useThemeColors();
  return (
    <View aria-hidden style={{ width: size, height: size }}>
      {color ? <LogoMonoShape size={size} color={colors[color]} /> : <LogoShape size={size} olive={colors.olive} honey={colors.honey} />}
    </View>
  );
}

/** A sign-in provider's mark ("Continue with Google"), in its own colours. Decorative. */
export function BrandMark({ name, size = theme.size.iconSm }: { name: BrandName; size?: number }) {
  const Shape = brandShapes[name];
  return (
    <View aria-hidden style={{ width: size, height: size }}>
      <Shape size={size} />
    </View>
  );
}
