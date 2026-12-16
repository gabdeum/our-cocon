import { View } from 'react-native';
import { cn } from '../cn';
import { IconButton } from './IconButton';
import { Text } from './Text';
import { TextField, type TextFieldProps } from './TextField';

/** The app badge's soft tone (member palette): each app keeps its own, never decoration. */
export type ChipInWayTone = 'sky' | 'lilac' | 'mint' | 'peach' | 'honey' | 'soft';

const tones: Record<ChipInWayTone, string> = {
  sky: 'bg-member-sky',
  lilac: 'bg-member-lilac',
  mint: 'bg-member-mint',
  peach: 'bg-member-peach',
  honey: 'bg-honey',
  soft: 'bg-surface-soft',
};

/** The app's badge: 36, radius 11, its initial. Also leads its row in the app picker. */
export function ChipInAppBadge({ name, tone }: { name: string; tone: ChipInWayTone }) {
  return (
    <View aria-hidden className={cn('h-[36px] w-[36px] items-center justify-center rounded-[11px]', tones[tone])}>
      <Text size={15} weight="900">
        {name.charAt(0).toUpperCase()}
      </Text>
    </View>
  );
}

export interface ChipInWayRowProps {
  /** "PayPal": app names aren't translated. */
  app: string;
  tone: ChipInWayTone;
  /** "Remove PayPal". */
  removeLabel: string;
  onRemove: () => void;
  /** The value's field: "PayPal.Me name", its placeholder, the one-line hint, a warning. */
  field: Omit<TextFieldProps, 'onCard' | 'size'>;
  disabled?: boolean;
}

/**
 * One way to chip in (ChipInWayRow README; OC-GiftChipInWays, spec 107): a white card with the
 * app's badge and name, a remove button, then its one field and hint.
 */
export function ChipInWayRow({ app, tone, removeLabel, onRemove, field, disabled }: ChipInWayRowProps) {
  return (
    <View className="gap-8 rounded-[22px] bg-surface-card px-16 pb-14 pt-12">
      <View className="flex-row items-center gap-10">
        <ChipInAppBadge name={app} tone={tone} />
        <Text size={17} weight="900" className="min-w-0 flex-1" numberOfLines={1}>
          {app}
        </Text>
        <IconButton icon="trash" label={removeLabel} variant="card" iconColor="inkMuted" onPress={onRemove} disabled={disabled} className="-mr-10 bg-transparent" />
      </View>
      <TextField {...field} size="sm" onCard editable={!disabled && field.editable !== false} />
    </View>
  );
}
