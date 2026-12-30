import { useId } from 'react';
import { Pressable, View } from 'react-native';
import { pressedState } from '../a11y';
import { cn, focusRing } from '../cn';
import { theme } from '../theme';
import { Text } from './Text';

export type SegmentedVariant = 'light' | 'pill' | 'tabs' | 'hug';

export interface Segment<K extends string> {
  key: K;
  label: string;
}

export interface SegmentedControlProps<K extends string> {
  segments: Segment<K>[];
  /** Null: none picked yet (a list's link from before Edit, spec 117). */
  value: K | null;
  onChange: (key: K) => void;
  /** light: settings (units, store) · pill: hugs content · tabs: switch the view (Ingredients · 9 / Steps · 6) · hug: light, sized to its labels (the calendar's views from 600, spec 070). */
  variant?: SegmentedVariant;
  /** Screen-reader name of the group. */
  label: string;
  /** Offline (Patterns.md › Offline): shows the choice, can't change it. */
  disabled?: boolean;
}

// bundle.css › SegmentedControl
const tracks: Record<SegmentedVariant, string> = {
  light: 'flex-row gap-4 rounded-md bg-surface-soft p-4',
  pill: 'self-start flex-row gap-4 rounded-pill bg-surface-soft p-4',
  tabs: 'flex-row gap-4 rounded-[20px] bg-ink p-[5px]',
  hug: 'self-start flex-row gap-4 rounded-md bg-surface-soft p-4',
};
const items: Record<SegmentedVariant, string> = {
  light: 'h-control-md flex-1 rounded-sm',
  pill: 'h-[36px] rounded-pill px-14',
  tabs: 'h-[48px] flex-1 rounded-lg',
  hug: 'h-control-md rounded-sm px-18',
};

/** Two to four exclusive options in one track (SegmentedControl README). */
export function SegmentedControl<K extends string>({ segments, value, onChange, variant = 'light', label, disabled, describedBy }: SegmentedControlProps<K> & { describedBy?: string }) {
  const tabs = variant === 'tabs';
  return (
    <View role={tabs ? 'tablist' : 'group'} aria-label={label} aria-describedby={describedBy} aria-disabled={disabled || undefined} className={cn(tracks[variant], disabled && 'opacity-dimmed')}>
      {segments.map((s) => {
        const on = s.key === value;
        return (
          <Pressable
            key={s.key}
            role={tabs ? 'tab' : 'button'}
            aria-selected={tabs ? on : undefined}
            {...(tabs ? {} : pressedState(on))}
            onPress={() => onChange(s.key)}
            disabled={disabled}
            aria-disabled={disabled || undefined}
            // The pill is 36 tall: the touch area still reaches 44.
            hitSlop={variant === 'pill' ? 4 : undefined}
            className={cn('items-center justify-center', items[variant], on && (tabs ? 'bg-honey' : 'bg-surface-card'), focusRing)}
            style={on && !tabs ? { boxShadow: theme.shadow.segment } : undefined}
          >
            <Text size={tabs ? 16 : variant === 'hug' ? 15 : 14} weight={on ? '900' : '700'} color={on ? 'ink' : tabs ? 'on-ink' : 'ink-muted'} numberOfLines={1}>
              {s.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * A setting with a few choices inside a settings card (OC-CalSettings › For you, spec 029): label
 * 16/800, optional hint, then the SegmentedControl; 1.5 px `line` divider like SettingRow's.
 */
export function SegmentedSettingRow<K extends string>({
  label,
  hint,
  aside,
  last,
  ...control
}: Omit<SegmentedControlProps<K>, 'label' | 'variant'> & {
  label: string;
  hint?: string;
  /** A live sample right of the label (onboarding Settings, spec 085): "Dinner at 19:30". */
  aside?: string;
  last?: boolean;
}) {
  const hintId = useId();
  // The group carries the label, so it's said once; the hint is linked to it on the web (spec 030).
  return (
    <View className={cn('gap-10 py-14', !last && 'border-b-[1.5px] border-line')}>
      <View>
        <View className="flex-row items-baseline justify-between gap-12">
          <Text size={16} weight="800" aria-hidden>
            {label}
          </Text>
          {aside ? (
            <Text size={14} weight="700" color="ink-muted" aria-live="polite" numberOfLines={1} className="shrink">
              {aside}
            </Text>
          ) : null}
        </View>
        {hint ? (
          <Text variant="caption" color="ink-muted" nativeID={hintId}>
            {hint}
          </Text>
        ) : null}
      </View>
      <SegmentedControl<K> label={label} describedBy={hint ? hintId : undefined} {...control} />
    </View>
  );
}
