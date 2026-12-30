import type { ReactNode } from 'react';
import { Image, Pressable, View } from 'react-native';
import { useLargeText } from '../a11y';
import { cn, focusRing } from '../cn';
import { Icon } from './Icon';
import { IconButton } from './IconButton';
import { Text } from './Text';

export interface PublicItemRowProps {
  kind: 'recipe' | 'gift';
  name: string;
  /** "1 h 45 · Serves 8", "$49 · lepetitatelier.com". */
  meta?: string;
  /** Under the meta, in olive: "In our recipes", or who made it. */
  note?: string;
  /** Without one: the recipe's first letter, or a gift, on a tinted square. */
  photoUri?: string;
  /** The placeholder's tint, by its place in the list. */
  tone?: 'peach' | 'honey' | 'sage';
  /** Opens it: the photo and the words are the link. */
  onPress?: () => void;
  /** The + at the end: "Save Gingerbread house to our recipes". `disabled`: offline, greyed. */
  add?: { label: string; onPress: () => void; disabled?: boolean; busy?: boolean };
  /** Already saved: a sage tick in the +'s place, with its name. */
  saved?: string;
  /** A card of its own (from 960, two a row) rather than a row of one card. */
  card?: boolean;
  /** `card`: the recipe open beside it from 960, a 2 px olive outline, `aria-current="page"`. */
  selected?: boolean;
  /** The last row of its card: no line under it. */
  last?: boolean;
}

const tones = { peach: 'bg-peach', honey: 'bg-honey', sage: 'bg-sage' } as const;

/** A recipe or an item of another family's list, with its + (PublicItemRow README, spec 115). */
export function PublicItemRow({ kind, name, meta, note, photoUri, tone = 'peach', onPress, add, saved, card, selected, last }: PublicItemRowProps) {
  const largeText = useLargeText();
  const photo = card ? 'h-[64px] w-[64px] rounded-[14px]' : 'h-[56px] w-[56px] rounded-[14px]';
  const inside: ReactNode = (
    <>
      {photoUri ? (
        <Image source={{ uri: photoUri }} resizeMode="cover" aria-hidden className={photo} />
      ) : (
        <View aria-hidden className={cn(photo, 'items-center justify-center', tones[tone])}>
          {kind === 'gift' ? (
            <Icon name="gift" size={24} />
          ) : (
            <Text size={19} weight="900">
              {name.charAt(0).toUpperCase()}
            </Text>
          )}
        </View>
      )}
      <View className="min-w-0 flex-1 gap-2">
        <Text size={card ? 17 : 16} weight="900" numberOfLines={largeText ? undefined : 2}>
          {name}
        </Text>
        {meta ? (
          <Text size={card ? 14 : 13} weight="600" color="ink-muted">
            {meta}
          </Text>
        ) : null}
        {note ? (
          <Text size={13} weight="800" color="olive-deep">
            {note}
          </Text>
        ) : null}
      </View>
    </>
  );
  return (
    <View className={cn('flex-row items-center gap-12', card ? cn('rounded-[20px] border-2 bg-surface-card p-8', selected ? 'border-olive' : 'border-surface-card') : 'py-10', !card && !last && 'border-b-[1.5px] border-line')}>
      {onPress ? (
        <Pressable role="link" aria-label={[name, meta, note].filter(Boolean).join(', ')} aria-current={selected ? 'page' : undefined} onPress={onPress} className={cn('min-w-0 flex-1 flex-row items-center gap-12 rounded-md', focusRing)}>
          {inside}
        </Pressable>
      ) : (
        <View className="min-w-0 flex-1 flex-row items-center gap-12">{inside}</View>
      )}
      {saved ? (
        <View role="img" aria-label={saved} className="h-[44px] w-[44px] items-center justify-center rounded-full bg-sage">
          <Icon name="check" size={20} color="oliveDeep" />
        </View>
      ) : add ? (
        <IconButton icon="plus" variant="soft" label={add.label} disabled={add.disabled || add.busy} aria-busy={add.busy} className={add.disabled || add.busy ? 'opacity-50' : undefined} onPress={add.onPress} />
      ) : null}
    </View>
  );
}
