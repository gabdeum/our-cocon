import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { cn, focusRing } from '../cn';
import { Icon } from './Icon';
import { Text } from './Text';

export interface ChoiceRowProps {
  label: string;
  selected: boolean;
  onPress: () => void;
  /** What sits before the label: a rating's number badge, a radio dot or a checkbox; none for a Yes/No pill. */
  mark?: { number: number } | 'radio' | 'checkbox';
  /** top_n with its picks made: 40 % and not pressable until one is unpicked. */
  dimmed?: boolean;
  /** `pill`: Yes / No, 58 tall, side by side, label centred. */
  size?: 'row' | 'pill';
}

/**
 * ChoiceRow README (spec 082, OC-Checkin): one answer of a check-in question. A white pill, 52 tall,
 * 2 px `line-strong` border; picked: olive fill and border, white text. Radio semantics for one
 * answer, checkbox for several (the group says which).
 */
export function ChoiceRow({ label, selected, onPress, mark, dimmed = false, size = 'row' }: ChoiceRowProps) {
  const multiple = mark === 'checkbox';
  return (
    <Pressable
      role={multiple ? 'checkbox' : 'radio'}
      aria-checked={selected}
      aria-disabled={dimmed || undefined}
      disabled={dimmed}
      onPress={onPress}
      className={cn(
        'flex-row items-center gap-12 rounded-pill border-2',
        size === 'pill' ? 'min-h-[58px] flex-1 justify-center px-16' : cn('min-h-[52px] py-4', typeof mark === 'object' ? 'px-8' : 'px-16'),
        selected ? 'border-olive bg-olive' : 'border-line-strong bg-surface-card active:bg-surface-card-pressed',
        dimmed && 'opacity-40',
        focusRing,
      )}
    >
      {typeof mark === 'object' ? (
        <View aria-hidden className={cn('h-[40px] w-[40px] items-center justify-center rounded-full', selected ? 'bg-surface-card' : 'bg-surface-soft')}>
          <Text size={16} weight="900" color={selected ? 'olive' : 'ink'}>
            {mark.number}
          </Text>
        </View>
      ) : mark === 'radio' ? (
        <View aria-hidden className={cn('h-[22px] w-[22px] items-center justify-center rounded-full border-2', selected ? 'border-on-olive' : 'border-line-dashed bg-surface-card')}>
          {selected ? <View className="h-[10px] w-[10px] rounded-full bg-on-olive" /> : null}
        </View>
      ) : mark === 'checkbox' ? (
        <View aria-hidden className={cn('h-[24px] w-[24px] items-center justify-center rounded-[8px]', selected ? 'bg-surface-card' : 'border-2 border-line-dashed bg-surface-card')}>
          {selected ? <Icon name="check" size={16} color="olive" /> : null}
        </View>
      ) : null}
      <Text size={16} weight="800" color={selected ? 'on-olive' : 'ink'} className={size === 'pill' ? 'text-center' : 'min-w-0 flex-1'}>
        {label}
      </Text>
    </Pressable>
  );
}

/** The answers of one question: `radiogroup` for one answer, `group` for several; Yes/No side by side. */
export function ChoiceGroup({ label, multiple = false, row = false, children }: { label: string; multiple?: boolean; row?: boolean; children: ReactNode }) {
  return (
    <View role={multiple ? 'group' : 'radiogroup'} aria-label={label} className={row ? 'flex-row gap-10' : 'gap-8'}>
      {children}
    </View>
  );
}
