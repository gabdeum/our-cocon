import { Image, Pressable, View } from 'react-native';
import { useLargeText } from '../a11y';
import { cn, focusRing } from '../cn';
import { Icon } from './Icon';
import { Tag } from './Tag';
import { Text } from './Text';

export interface GiftCardProps {
  layout: 'box' | 'row';
  name: string;
  /** "Le Petit Atelier" or "lepetitatelier.com"; null when unknown. */
  shop: string | null;
  /** "$129", formatted by the caller; null when there's no price. */
  price: string | null;
  /** A signed link to the gift's photo; none: a peach tile with the gift icon. */
  photoUri?: string;
  /** "Most wanted" when it is (honey tag). */
  mostWanted?: string;
  /** "Taken" or "Taken by Eva" (ink tag, spec 108). */
  taken?: string;
  /** "$45 of $180": what guests chipped in so far (spec 108). */
  progress?: string;
  onPress?: () => void;
}

/**
 * A gift on a gift list (GiftCard README; OC-Gifts, spec 107): a box in a 2–4 column grid (photo
 * 1:1, name, shop, price, the Taken tag) or a row (64 thumbnail). One link: the screen reader reads
 * the name, the price, the shop and the tags in that order.
 */
export function GiftCard({ layout, name, shop, price, photoUri, mostWanted, taken, progress, onPress }: GiftCardProps) {
  const largeText = useLargeText();
  const label = [name, price, shop, mostWanted, taken, progress].filter(Boolean).join(', ');
  const photo = (className: string, icon: number) =>
    photoUri ? (
      <Image source={{ uri: photoUri }} resizeMode="cover" aria-hidden className={className} />
    ) : (
      <View aria-hidden className={cn(className, 'items-center justify-center bg-peach')}>
        <Icon name="gift" size={icon} color="peachInk" />
      </View>
    );

  if (layout === 'row') {
    return (
      <Pressable role="link" aria-label={label} onPress={onPress} className={cn('flex-row items-center gap-12 rounded-[22px] bg-surface-card p-10 active:bg-surface-card-pressed', focusRing)}>
        {photo('h-[64px] w-[64px] rounded-[14px]', 24)}
        <View className="min-w-0 flex-1 gap-2">
          {mostWanted ? <Tag label={mostWanted} tone="honey" /> : null}
          <Text size={16} weight="900" numberOfLines={largeText ? undefined : 2}>
            {name}
          </Text>
          {price || shop ? (
            <Text size={13} weight="600" color="ink-muted" numberOfLines={1}>
              {[price, shop].filter(Boolean).join(' · ')}
            </Text>
          ) : null}
          {progress ? (
            <Text size={13} weight="800" color="olive-deep">
              {progress}
            </Text>
          ) : null}
        </View>
        {taken ? <Tag label={taken} tone="ink" /> : null}
      </Pressable>
    );
  }

  return (
    <Pressable role="link" aria-label={label} onPress={onPress} className={cn('overflow-hidden rounded-[22px] bg-surface-card active:bg-surface-card-pressed', focusRing)}>
      <View>
        {photo('aspect-square w-full', 40)}
        {mostWanted ? (
          <View className="absolute left-8 top-8">
            <Tag label={mostWanted} tone="honey" />
          </View>
        ) : null}
      </View>
      <View className="gap-4 px-12 pb-12 pt-10">
        <Text size={15} weight="900" numberOfLines={largeText ? undefined : 2}>
          {name}
        </Text>
        {shop ? (
          <Text size={13} weight="600" color="ink-muted" numberOfLines={1}>
            {shop}
          </Text>
        ) : null}
        {price || taken ? (
          <View className="mt-2 flex-row flex-wrap items-center justify-between gap-6">
            {price ? (
              <Text size={17} weight="900" style={{ fontVariant: ['tabular-nums'] }}>
                {price}
              </Text>
            ) : (
              <View />
            )}
            {taken ? <Tag label={taken} tone="ink" /> : null}
          </View>
        ) : null}
        {progress ? (
          <Text size={13} weight="800" color="olive-deep">
            {progress}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}
