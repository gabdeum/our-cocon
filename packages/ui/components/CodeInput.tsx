import { useId, useRef, useState } from 'react';
import { TextInput, View, type TextInputInstance } from 'react-native';
import { cn } from '../cn';
import { theme } from '../theme';
import { FieldWarning } from './TextField';
import { Text } from './Text';

export interface CodeInputProps {
  label: string;
  /** The digits typed so far, at most `length`. */
  value: string;
  onChange: (digits: string) => void;
  /**
   * Text pasted or typed into one box all at once (a whole link, spec 084/086). Return true when the
   * screen handled it; otherwise its digits fill the boxes.
   */
  onPaste?: (text: string) => boolean;
  /** Spoken name of each box: (n) => "Digit 1". */
  digitLabel: (n: number) => string;
  hint?: string;
  /** Not found, expired, too many tries: warn colours and the message under the boxes. */
  warning?: string;
  length?: number;
  /** Expanded layout (spec 089): 64-tall boxes. */
  tall?: boolean;
}

/**
 * Invite code boxes (CodeInput README; OC-Onboarding-JoinCode): one box per digit, 58 tall,
 * radius 16, 24/900 tabular; typing moves to the next box, Backspace on an empty box to the one
 * before, and pasting fills them all.
 */
export function CodeInput({ label, value, onChange, onPaste, digitLabel, hint, warning, length = 6, tall = false }: CodeInputProps) {
  const id = useId();
  const refs = useRef<(TextInputInstance | null)[]>([]);
  const [focused, setFocused] = useState<number | null>(null);
  const digits = value.slice(0, length).split('');

  const focus = (i: number) => refs.current[Math.max(0, Math.min(length - 1, i))]?.focus();

  const change = (i: number, text: string) => {
    if (text.length > 1) {
      if (onPaste?.(text)) return;
      const pasted = text.replace(/\D/g, '');
      if (pasted.length > 1) {
        const next = (value.slice(0, i) + pasted).slice(0, length);
        onChange(next);
        focus(next.length);
        return;
      }
    }
    const d = text.replace(/\D/g, '').slice(-1);
    if (!d) return;
    const next = (value.slice(0, i) + d).slice(0, length);
    onChange(next);
    focus(i + 1);
  };

  const backspace = (i: number) => {
    if (digits[i]) onChange(value.slice(0, i));
    else if (i > 0) {
      onChange(value.slice(0, i - 1));
      focus(i - 1);
    }
  };

  return (
    <View className="gap-8">
      <Text nativeID={`${id}-label`} size={16} weight="800">
        {label}
      </Text>
      <View className="flex-row gap-8" aria-labelledby={`${id}-label`}>
        {Array.from({ length }, (_, i) => (
          <TextInput
            key={i}
            ref={(r) => {
              refs.current[i] = r;
            }}
            aria-label={digitLabel(i + 1)}
            aria-invalid={warning ? true : undefined}
            aria-describedby={warning ? `${id}-warn` : hint ? `${id}-hint` : undefined}
            value={digits[i] ?? ''}
            onChangeText={(t) => change(i, t)}
            onKeyPress={(e) => {
              if (e.nativeEvent.key === 'Backspace') backspace(i);
            }}
            onFocus={() => setFocused(i)}
            onBlur={() => setFocused(null)}
            keyboardType="number-pad"
            inputMode="numeric"
            autoComplete={i === 0 ? 'one-time-code' : 'off'}
            textContentType={i === 0 ? 'oneTimeCode' : 'none'}
            selectTextOnFocus
            className={cn(
              'min-w-0 flex-1 rounded-[16px] border-2 text-center',
              tall ? 'h-[64px]' : 'h-[58px]',
              warning ? 'border-warn-border bg-warn-soft text-warn' : cn('bg-surface-card text-ink', focused === i || digits[i] ? 'border-olive' : 'border-line-strong'),
            )}
            style={{ fontVariant: ['tabular-nums'], fontFamily: theme.font[900], fontSize: 24 }}
          />
        ))}
      </View>
      {warning ? <FieldWarning nativeID={`${id}-warn`} text={warning} /> : null}
      {hint && !warning ? (
        <Text nativeID={`${id}-hint`} size={13} weight="600" color="ink-muted">
          {hint}
        </Text>
      ) : null}
    </View>
  );
}
