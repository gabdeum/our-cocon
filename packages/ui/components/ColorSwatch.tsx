import { Pressable, View } from 'react-native';
import { cn, focusRing } from '../cn';
import { useThemeColors } from '../ThemeProvider';
import { avatarFills, memberEdges, type MemberColor } from './Avatar';
import { Text } from './Text';

export interface SwatchOption {
  color: MemberColor;
  /** `selected`: mine, or the one being picked (double ring). `taken`: someone else's, can't be picked. */
  state: 'selected' | 'taken' | 'free';
  /** Who has it: shown on taken and selected swatches. */
  initial?: string;
  /** Spoken name: "Sky, taken" / "Lilac, free" / "Honey, your color". */
  accessibilityLabel: string;
  /** `round` only: the line under the swatch, the colour's name or, when taken, who has it. */
  caption?: string;
}

export interface ColorSwatchProps {
  /** The group's spoken name ("My color"). */
  label: string;
  options: readonly SwatchOption[];
  onSelect: (color: MemberColor) => void;
  disabled?: boolean;
  /**
   * `round` (spec 084, onboarding About you): 46 round swatches in a 58 ring, the caption under each,
   * no card. 4 × 2, or 8 in a row with `wide` (50 in a 62 ring).
   */
  variant?: 'tile' | 'round';
  wide?: boolean;
}

/** Member color picker (ColorSwatch README): 4 × 2 in a white card; taken colors show who has them. */
export function ColorSwatch({ label, options, onSelect, disabled = false, variant = 'tile', wide = false }: ColorSwatchProps) {
  const colors = useThemeColors();
  if (variant === 'round') return <RoundSwatches label={label} options={options} onSelect={onSelect} disabled={disabled} wide={wide} />;
  const rows = [options.slice(0, 4), options.slice(4, 8)].filter((r) => r.length > 0);
  return (
    <View role="radiogroup" aria-label={label} className="gap-10 rounded-[22px] bg-surface-card p-14">
      {rows.map((row, r) => (
        <View key={r} className="flex-row gap-10">
          {row.map((o) => {
            const selected = o.state === 'selected';
            const locked = disabled || o.state === 'taken';
            return (
              <Pressable
                key={o.color}
                role="radio"
                aria-checked={selected}
                aria-disabled={locked}
                aria-label={o.accessibilityLabel}
                disabled={locked}
                onPress={() => onSelect(o.color)}
                className={cn('h-[60px] flex-1 items-center justify-center rounded-[18px] border', avatarFills[o.color], memberEdges[o.color], focusRing)}
                style={selected ? { boxShadow: `0 0 0 3px ${colors.surfaceCard}, 0 0 0 6px ${colors.ink}` } : undefined}
              >
                {o.state !== 'free' && o.initial ? (
                  <Text size={18} weight="900">
                    {o.initial}
                  </Text>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

/** ColorSwatch README › Round: the onboarding colour grid. Selected = 3 px olive ring. */
function RoundSwatches({ label, options, onSelect, disabled, wide }: Required<Pick<ColorSwatchProps, 'label' | 'options' | 'onSelect' | 'disabled' | 'wide'>>) {
  const rows = wide ? [options] : [options.slice(0, 4), options.slice(4, 8)].filter((r) => r.length > 0);
  return (
    <View role="radiogroup" aria-label={label} className="gap-8">
      {rows.map((row, r) => (
        <View key={r} className="flex-row gap-8">
          {row.map((o) => {
            const selected = o.state === 'selected';
            const taken = o.state === 'taken';
            const locked = disabled || taken;
            return (
              <Pressable
                key={o.color}
                role="radio"
                aria-checked={selected}
                aria-disabled={locked}
                aria-label={o.accessibilityLabel}
                disabled={locked}
                onPress={() => onSelect(o.color)}
                className={cn('min-h-[78px] flex-1 items-center gap-4 rounded-md', focusRing)}
              >
                <View
                  className={cn(
                    'items-center justify-center rounded-pill border-[3px]',
                    wide ? 'h-[62px] w-[62px]' : 'h-[58px] w-[58px]',
                    selected ? 'border-olive' : 'border-transparent',
                  )}
                >
                  <View
                    className={cn('items-center justify-center rounded-pill border', wide ? 'h-[50px] w-[50px]' : 'h-[46px] w-[46px]', avatarFills[o.color], memberEdges[o.color])}
                  >
                    {taken && o.initial ? (
                      <Text size={18} weight="900">
                        {o.initial}
                      </Text>
                    ) : null}
                  </View>
                </View>
                {o.caption ? (
                  <Text size={13} weight={taken ? '800' : '700'} color={taken ? 'ink' : 'ink-muted'} numberOfLines={1}>
                    {o.caption}
                  </Text>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}
