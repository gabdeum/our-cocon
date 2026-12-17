import { View } from 'react-native';
import { Choice, PillRow } from './Pill';
import { SegmentedControl } from './SegmentedControl';
import { Text } from './Text';
import { TextField } from './TextField';

export type AmountUnit = 'money' | 'percent';

export interface AmountPillsProps<K extends string> {
  /** "How much?" over the pills. */
  title: string;
  /** The amount picked, big ("$32"), and what it is ("25% of $129"), beside the title. */
  amount: string | null;
  detail: string | null;
  /** The pills' group, for screen readers: "How much". */
  label: string;
  /** 25% · 50% · Full (or All that's left), then Other last. */
  options: { key: K; label: string }[];
  value: K;
  onChange: (key: K) => void;
  /** The pill that opens the field ("Other"). */
  otherKey: K;
  other: {
    value: string;
    onChange: (text: string) => void;
    /** "Amount" or "Percent of the price", as the unit says. */
    label: string;
    unit: AmountUnit;
    onUnit: (unit: AmountUnit) => void;
    /** "$" and "%". */
    units: Record<AmountUnit, string>;
    unitLabel: string;
    /** Without a price there's nothing to take a percent of. */
    percent: boolean;
  };
}

/**
 * How much a guest chips in (AmountPills README; OC-GiftGive, spec 108): the title with the amount
 * beside it (live for screen readers), the pills as Choice pills, and with Other a field and a
 * $ / % switch.
 */
export function AmountPills<K extends string>({ title, amount, detail, label, options, value, onChange, otherKey, other }: AmountPillsProps<K>) {
  return (
    <View className="gap-8">
      <View className="flex-row flex-wrap items-baseline justify-between gap-x-12">
        <Text size={15} weight="800">
          {title}
        </Text>
        <View aria-live="polite" className="flex-row items-baseline gap-6">
          {amount ? (
            <Text size={28} weight="900" style={{ fontVariant: ['tabular-nums'] }}>
              {amount}
            </Text>
          ) : null}
          {detail ? (
            <Text size={14} weight="800" color="ink-muted">
              {detail}
            </Text>
          ) : null}
        </View>
      </View>
      <View role="group" aria-label={label}>
        <PillRow>
          {options.map((o) => (
            <Choice key={o.key} label={o.label} selected={o.key === value} onPress={() => onChange(o.key)} />
          ))}
        </PillRow>
      </View>
      {value === otherKey ? (
        <View className="flex-row items-end gap-8">
          <View className="min-w-0 flex-1">
            <TextField label={other.label} labelHidden value={other.value} onChangeText={other.onChange} inputMode="decimal" autoFocus />
          </View>
          {other.percent ? (
            <View className="w-[104px]">
              <SegmentedControl
                label={other.unitLabel}
                segments={[
                  { key: 'money', label: other.units.money },
                  { key: 'percent', label: other.units.percent },
                ]}
                value={other.unit}
                onChange={other.onUnit}
              />
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
