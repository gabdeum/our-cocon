import { useEffect, useRef, useState } from 'react';
import { Pressable, type PressableProps } from 'react-native';
import { cn, focusRing } from '../cn';
import { Icon } from './Icon';

export interface WatchedButtonProps extends Omit<PressableProps, 'children' | 'style' | 'disabled'> {
  /** "Mark Dune: Part Two as watched today"; when done: "Already marked watched today". */
  label: string;
  /** Marked today already: greyed until tomorrow, and a tap does nothing. */
  done: boolean;
  /** Can't mark now (offline): greyed the same way. */
  disabled?: boolean;
}

/**
 * WatchedButton README (spec 109, design/ui/OC-Lists.md › Movies): the round eye on a movie row
 * that logs a watch. Never shown as ticked: a title is watched again and again. Three states:
 * ready (white, 2 px olive ring, olive-deep eye), pressed (honey for a moment, as feedback), and
 * greyed once today's watch is logged.
 */
export function WatchedButton({ label, done, disabled, onPress, className, ...props }: WatchedButtonProps) {
  const [flash, setFlash] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const off = done || disabled === true;
  return (
    <Pressable
      role="button"
      aria-label={label}
      aria-disabled={off}
      disabled={off}
      onPress={(e) => {
        setFlash(true);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setFlash(false), 600);
        onPress?.(e);
      }}
      className={cn(
        'h-control-md w-control-md shrink-0 items-center justify-center rounded-full border-2',
        off ? 'border-line bg-surface-soft opacity-50' : flash ? 'border-honey bg-honey' : 'border-olive bg-surface-card active:bg-surface-card-pressed',
        focusRing,
        className,
      )}
      {...props}
    >
      <Icon name="view-only" size={22} color={off ? 'inkMuted' : flash ? 'ink' : 'oliveDeep'} />
    </Pressable>
  );
}
