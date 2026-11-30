import { Pressable, View } from 'react-native';
import { cn, focusRing } from '../cn';
import { Text } from './Text';

const segment = (i: number, current: number) => (i < current ? 'bg-olive-muted' : i === current ? 'bg-olive' : 'bg-line-strong');

export interface FormProgressProps<K extends string> {
  sections: { key: K; label: string }[];
  current: K;
  onSelect: (key: K) => void;
}

/** Form sections (Progress README › oc-formnav): bar 6 tall + label; each one opens its section. */
export function FormProgress<K extends string>({ sections, current, onSelect }: FormProgressProps<K>) {
  const at = sections.findIndex((s) => s.key === current);
  return (
    <View className="flex-row gap-6">
      {sections.map((s, i) => (
        <Pressable
          key={s.key}
          role="link"
          aria-current={i === at ? 'step' : undefined}
          onPress={() => onSelect(s.key)}
          className={cn('min-h-touch-min flex-1 gap-6', focusRing)}
        >
          <View className={cn('h-6 rounded-[3px]', segment(i, at))} />
          <Text size={13} weight={i === at ? '900' : '700'} color={i === at ? 'ink' : 'ink-muted'} numberOfLines={1}>
            {s.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

export interface CookProgressProps {
  count: number;
  /** 0-based. */
  current: number;
  onSelect: (index: number) => void;
  /** "Step 2 of 6". */
  stepLabel: string;
  /** Right-hand hint (14/700 muted). */
  hint?: string;
  /** Screen-reader name of each segment: (i) => "Go to step 3". */
  segmentLabel: (index: number) => string;
}

/** Cooking-mode steps (Progress README › --cook): 8-tall bars in 44-tall tap areas; tap jumps. */
export function CookProgress({ count, current, onSelect, stepLabel, hint, segmentLabel }: CookProgressProps) {
  return (
    <View className="gap-6">
      <View className="flex-row gap-6">
        {Array.from({ length: count }, (_, i) => (
          <Pressable
            key={i}
            role="button"
            aria-label={segmentLabel(i)}
            aria-current={i === current ? 'step' : undefined}
            onPress={() => onSelect(i)}
            className={cn('min-h-touch-min flex-1 justify-center', focusRing)}
          >
            <View className={cn('h-8 rounded-[4px]', segment(i, current))} />
          </Pressable>
        ))}
      </View>
      <View className="flex-row items-center justify-between gap-8">
        <Text size={14} weight="900" color="olive" uppercase>
          {stepLabel}
        </Text>
        {hint ? (
          <Text size={14} weight="700" color="ink-muted">
            {hint}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/**
 * Spec 051: where a cook is, on its "In progress" card (Progress README › Step bar): 5-tall
 * segments, gap 3, display only. Hidden from screen readers; the card's text says the step.
 */
export function StepBar({ count, current }: { count: number; current: number }) {
  return (
    <View aria-hidden className="flex-row gap-[3px]">
      {Array.from({ length: count }, (_, i) => (
        <View key={i} className={cn('h-[5px] flex-1 rounded-[3px]', segment(i, current))} />
      ))}
    </View>
  );
}

/**
 * Spec 082: a check-in's questions (Progress README › Question bar): one 8-tall segment per
 * question, gap 6, display only; `role="progressbar"` named "Question 2 of 5". `thin`: the
 * onboarding steps' 6-tall bar (spec 084), named "Step 1 of 6"; with `onSelect` its steps already
 * reached can be tapped to go back to them.
 */
export function QuestionProgress({
  count,
  current,
  label,
  thin = false,
  onSelect,
  segmentLabel,
}: {
  count: number;
  current: number;
  label: string;
  thin?: boolean;
  /**
   * Onboarding (spec 084): tap a step already reached to go back to it, as CookProgress's segments
   * do (44-tall tap areas). Return false from `canSelect` for the steps that can't be opened again.
   */
  onSelect?: { go: (index: number) => void; canSelect: (index: number) => boolean };
  /** Screen-reader name of each selectable segment: (i) => "Go to step 2 of 6". */
  segmentLabel?: (index: number) => string;
}) {
  const bar = (i: number) => <View className={cn(thin ? 'h-[6px]' : 'h-8', 'rounded-pill', !onSelect && 'flex-1', segment(i, current))} />;
  if (onSelect) {
    return (
      <View role="group" aria-label={label} className="flex-1 flex-row gap-6">
        {Array.from({ length: count }, (_, i) =>
          i < current && onSelect.canSelect(i) ? (
            <Pressable
              key={i}
              role="button"
              aria-label={segmentLabel?.(i)}
              onPress={() => onSelect.go(i)}
              className={cn('min-h-touch-min flex-1 justify-center', focusRing)}
            >
              {bar(i)}
            </Pressable>
          ) : (
            <View key={i} aria-current={i === current ? 'step' : undefined} aria-hidden={i !== current} className="min-h-touch-min flex-1 justify-center">
              {bar(i)}
            </View>
          ),
        )}
      </View>
    );
  }
  return (
    <View role="progressbar" aria-label={label} aria-valuemin={1} aria-valuemax={count} aria-valuenow={current + 1} className="flex-1 flex-row gap-6">
      {Array.from({ length: count }, (_, i) => (
        <View key={i} className={cn(thin ? 'h-[6px]' : 'h-8', 'flex-1 rounded-pill', segment(i, current))} />
      ))}
    </View>
  );
}
