import { Text as RNText, type TextProps as RNTextProps } from 'react-native';
import { theme } from '../theme';
import { cn } from '../cn';

export type TextVariant = keyof typeof theme.text;
export type Weight = keyof typeof theme.font;
/** Text colours allowed by Extending.md's pairing table (plus danger and ink-faint for their one use). */
export type TextColor = 'ink' | 'ink-muted' | 'ink-soft' | 'ink-faint' | 'olive' | 'olive-deep' | 'warn' | 'on-olive' | 'on-ink' | 'peach-ink' | 'danger' | 'surface-page' | 'honey' | 'danger-on-ink';
/**
 * Spec 096 FR-016, the long-text rules (French runs ~20–30 % longer than English):
 * - `wrap`: onto more lines (greetings, sentences, empty states, labels that can drop a line);
 * - `oneLine`: one line ending with "…" (titles, row lines, "See all…", buttons in a row);
 * - `fixed`: never shrinks or cuts (numbers, badges, "Now", Undo).
 */
export type TextFit = 'wrap' | 'oneLine' | 'fixed';

const colorClass: Record<TextColor, string> = {
  ink: 'text-ink',
  'ink-muted': 'text-ink-muted',
  'ink-soft': 'text-ink-soft',
  'ink-faint': 'text-ink-faint',
  olive: 'text-olive',
  'olive-deep': 'text-olive-deep',
  warn: 'text-warn',
  'on-olive': 'text-on-olive',
  'on-ink': 'text-on-ink',
  'peach-ink': 'text-peach-ink',
  danger: 'text-danger',
  // bundle.css uses it for text on the dark timer card.
  'surface-page': 'text-surface-page',
  // Spec 096: on Home's dark cooking card, the running timer (on ink) and "Stop" (on ink-lift).
  honey: 'text-honey',
  'danger-on-ink': 'text-danger-on-ink',
};

const fits = {
  wrap: { flexShrink: 1, minWidth: 0 },
  oneLine: { flexShrink: 1, minWidth: 0 },
  fixed: { flexShrink: 0 },
} as const;

export interface TextProps extends RNTextProps {
  /** A text style from tokens.json. */
  variant?: TextVariant;
  /** Overrides the variant's size, for component sizes bundle.css sets directly (e.g. 14 px pills). */
  size?: number;
  weight?: Weight;
  color?: TextColor;
  tabular?: boolean;
  uppercase?: boolean;
  align?: 'left' | 'center' | 'right';
  strike?: boolean;
  underline?: boolean;
  /** How it copes with long text (spec 096 FR-016). */
  fit?: TextFit;
  className?: string;
}

/**
 * Spec 051 FR-008: a quiet second line people still read (an ingredient's detail, a grocery row's
 * source), 13/600 ink-soft at 1.35.
 */
export function DetailText({ children, className }: { children: string; className?: string }) {
  return (
    <Text size={13} weight="600" color="ink-soft" className={className} style={{ lineHeight: 17.5 }}>
      {children}
    </Text>
  );
}

/** Nunito text from the type tokens. Weights map to their own font files (Nunito_900Black…). */
export function Text({
  variant = 'body',
  size,
  weight,
  color = 'ink',
  tabular,
  uppercase,
  align,
  strike,
  underline,
  fit,
  className,
  style,
  ...props
}: TextProps) {
  const t = theme.text[variant];
  const w = weight ?? (t.fontWeight as Weight);
  const fontSize = size ?? t.fontSize;
  return (
    <RNText
      className={cn(colorClass[color], uppercase && 'uppercase', strike && 'line-through', underline && 'underline', className)}
      style={[
        {
          fontFamily: theme.font[w],
          fontSize,
          lineHeight: size ? undefined : t.lineHeight,
          letterSpacing: t.letterSpacing,
          textAlign: align,
          // Left out, never `undefined`: React Native crashes when fontVariant goes from a value to
          // `undefined` (Home's cooking card did that when its timer was paused or stopped).
          ...(tabular ? { fontVariant: ['tabular-nums' as const] } : null),
        },
        fit ? fits[fit] : undefined,
        style,
      ]}
      {...(fit === 'oneLine' ? { numberOfLines: 1, ellipsizeMode: 'tail' as const } : null)}
      {...props}
    />
  );
}
