import { View } from 'react-native';
import { cn } from '../cn';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

export type CalloutVariant = 'tip' | 'temp' | 'ai' | 'info' | 'warn' | 'context';

export interface CalloutProps {
  variant: CalloutVariant;
  text: string;
  /** tip: "Chef's tip" · temp: "Temperature check:" · ai: "AI" (badge). */
  label?: string;
  /** info and context: optional icon. */
  icon?: IconName;
  /** Cooking mode: radius 18, tip text 16. */
  cook?: boolean;
  className?: string;
}

/** A tinted block of context (Callout README). One idea, at most two sentences. */
export function Callout({ variant, text, label, icon, cook, className }: CalloutProps) {
  const box = cn('px-14 py-12', cook ? 'rounded-[18px]' : 'rounded-lg', variant === 'tip' ? 'bg-surface-soft' : variant === 'warn' ? 'bg-warn-soft' : 'bg-sage', className);
  const lh = (size: number) => ({ lineHeight: size * 1.4 });

  if (variant === 'tip') {
    return (
      <View className={cn(box, 'gap-[2px]')}>
        {label ? (
          <Text size={12} weight="900" color="warn" uppercase style={{ letterSpacing: 0.7 }}>
            {label}
          </Text>
        ) : null}
        <Text size={cook ? 16 : 15} weight="600" style={lh(cook ? 16 : 15)}>
          {text}
        </Text>
      </View>
    );
  }

  const iconName: IconName | undefined = variant === 'temp' ? 'thermometer' : variant === 'warn' ? 'warning' : icon;
  // Spec 082: the check-in's context line, sage with olive-deep text and icon (OC-Checkin).
  const tone = variant === 'warn' ? 'warn' : variant === 'context' ? 'olive-deep' : 'ink';
  return (
    // A warning is said as soon as it shows: it's usually why something didn't work (spec 030).
    <View role={variant === 'warn' ? 'alert' : undefined} className={cn(box, 'flex-row gap-10', variant === 'context' ? 'items-center' : 'items-start')}>
      {variant === 'ai' && label ? (
        <View className="rounded-[8px] bg-surface-card px-[7px] py-[3px]">
          <Text size={12} weight="900">
            {label}
          </Text>
        </View>
      ) : null}
      {iconName ? <Icon name={iconName} color={tone === 'olive-deep' ? 'oliveDeep' : tone} /> : null}
      <Text size={variant === 'ai' ? 14 : 15} weight="700" color={tone} className="flex-1" style={lh(variant === 'ai' ? 14 : 15)}>
        {variant === 'temp' && label ? (
          <Text size={15} weight="900">
            {label}{' '}
          </Text>
        ) : null}
        {text}
      </Text>
    </View>
  );
}
