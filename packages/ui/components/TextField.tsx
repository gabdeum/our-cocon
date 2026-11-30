import { useId, useState, type Ref } from 'react';
import { Pressable, TextInput, View, type TextInputInstance, type TextInputProps } from 'react-native';
import { cn, focusRing } from '../cn';
import { theme } from '../theme';
import { useThemeColors } from '../ThemeProvider';
import { Icon } from './Icon';
import { Text } from './Text';

export interface TextFieldProps extends Omit<TextInputProps, 'style' | 'placeholderTextColor'> {
  label: string;
  /** "(optional)" after the label, in ink-muted. */
  optionalLabel?: string;
  hint?: string;
  /** "54 / 140" on the right of the hint. */
  counter?: string;
  /** Warns, never blocks typing: "Pick a unit so we can convert and scale it." */
  warning?: string;
  /** `title`: 56 tall, 18/800, the add sheet's "What's happening?" (OC-CalAdd). */
  size?: 'md' | 'sm' | 'title';
  /** Read by screen readers only: rows whose design labels them by place (OC-EditIngredients). */
  labelHidden?: boolean;
  /** Spec 082: the check-in's long answer, min 140 tall, growing to 6 lines then scrolling. */
  tall?: boolean;
  /** Inside a white card (OC-CalAddMore's surprise card): the input takes the page's cream. */
  onCard?: boolean;
  className?: string;
  /** To focus it again or edit its text in place (the notes toolbar, spec 074). */
  ref?: Ref<TextInputInstance>;
}

/** TextField README › Warning: the message under a field or a group of choices (the add sheet's Who). */
export function FieldWarning({ text, nativeID }: { text: string; nativeID?: string }) {
  return (
    <View nativeID={nativeID} role="alert" className="flex-row items-center gap-8">
      <Icon name="warning" size={18} color="warn" />
      <Text size={14} weight="700" color="warn" className="flex-1">
        {text}
      </Text>
    </View>
  );
}

/** Labelled input with a hint and a friendly warning (TextField README). `multiline` is the textarea. */
export function TextField({ label, optionalLabel, hint, counter, warning, size = 'md', labelHidden, multiline, tall, onCard, className, onFocus, onBlur, ref, ...props }: TextFieldProps) {
  const colors = useThemeColors();
  const [focused, setFocused] = useState(false);
  const hintId = useId();
  const warnId = useId();
  const sm = size === 'sm';
  const text = multiline
    ? { fontFamily: theme.font[600], fontSize: 16, lineHeight: 16 * 1.45 }
    : size === 'title'
      ? { fontFamily: theme.font[800], fontSize: 18 }
      : { fontFamily: theme.font[700], fontSize: sm ? 16 : 17 };
  return (
    <View className={cn('gap-6', className)}>
      {labelHidden ? null : (
        <Text size={15} weight="900" nativeID={`${hintId}-label`}>
          {label}
          {optionalLabel ? (
            <Text size={15} weight="600" color="ink-muted">
              {' '}
              {optionalLabel}
            </Text>
          ) : null}
        </Text>
      )}
      <TextInput
        ref={ref}
        aria-label={label}
        aria-describedby={[warning ? warnId : null, hint ? hintId : null].filter(Boolean).join(' ') || undefined}
        aria-invalid={warning ? true : undefined}
        multiline={multiline}
        placeholderTextColor={colors.inkMuted}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        className={cn(
          'w-full border-2 web:outline-none',
          multiline ? cn(tall ? 'max-h-[164px] min-h-[140px]' : 'min-h-[76px]', 'rounded-lg px-16 py-12') : sm ? 'h-[46px] rounded-[12px] px-12' : size === 'title' ? 'h-[56px] rounded-lg px-16' : 'h-control-lg rounded-lg px-16',
          warning ? 'border-warn-border bg-warn-soft text-warn' : cn(onCard ? 'bg-surface-page text-ink' : 'bg-surface-card text-ink', focused ? 'border-olive' : 'border-line-strong'),
        )}
        style={text}
        {...props}
      />
      {warning ? <FieldWarning text={warning} nativeID={warnId} /> : null}
      {hint || counter ? (
        <View className="flex-row justify-between gap-8">
          {hint ? (
            <Text variant="caption" color="ink-muted" nativeID={hintId} className="flex-1">
              {hint}
            </Text>
          ) : (
            <View />
          )}
          {counter ? (
            <Text variant="caption" color="ink-muted" tabular>
              {counter}
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

export interface PickerFieldProps {
  label: string;
  /** The picked choice's label, or null to show the placeholder. */
  value: string | null;
  /** "Pick one" */
  placeholder: string;
  onPress: () => void;
  disabled?: boolean;
  className?: string;
}

/**
 * A field whose value is picked from a list in a sheet (TextField README › Picker): looks like the
 * input, with a chevron; tapping it opens the sheet (OC-EditBasics › Cuisine).
 */
export function PickerField({ label, value, placeholder, onPress, disabled, className }: PickerFieldProps) {
  return (
    <View className={cn('gap-6', className)}>
      <Text size={15} weight="900" aria-hidden>
        {label}
      </Text>
      <Pressable
        role="button"
        aria-label={`${label}: ${value ?? placeholder}`}
        aria-haspopup="dialog"
        onPress={onPress}
        disabled={disabled}
        className={cn('h-control-lg flex-row items-center justify-between gap-8 rounded-lg border-2 border-line-strong bg-surface-card pl-16 pr-12 active:bg-surface-soft', focusRing)}
      >
        <Text size={17} weight={value ? '700' : '600'} color={value ? 'ink' : 'ink-muted'} numberOfLines={1} className="shrink">
          {value ?? placeholder}
        </Text>
        <Icon name="chevron-right" size={18} color="inkMuted" />
      </Pressable>
    </View>
  );
}

export interface SearchFieldProps extends Omit<TextInputProps, 'style' | 'placeholderTextColor'> {
  /** Visually hidden label (read by screen readers). */
  label: string;
  /** "Try “leek” or “quick”". */
  hint?: string;
  className?: string;
}

/** Search input (TextField README › Search): 52 tall, radius 18, search icon. */
export function SearchField({ label, hint, className, ...props }: SearchFieldProps) {
  const colors = useThemeColors();
  return (
    <View className={cn('gap-6', className)}>
      <View className="h-[52px] flex-row items-center gap-10 rounded-[18px] border-2 border-line-strong bg-surface-card px-16">
        <Icon name="search" color="inkMuted" />
        <TextInput
          role="searchbox"
          aria-label={label}
          placeholderTextColor={colors.inkMuted}
          className="min-w-0 flex-1 text-ink web:outline-none"
          style={{ fontFamily: theme.font[600], fontSize: 16 }}
          {...props}
        />
      </View>
      {hint ? (
        <Text variant="caption" color="ink-muted">
          {hint}
        </Text>
      ) : null}
    </View>
  );
}
