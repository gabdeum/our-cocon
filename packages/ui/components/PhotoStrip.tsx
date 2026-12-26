import { Image, Pressable, ScrollView, View } from 'react-native';
import { cn, focusRing } from '../cn';
import { Icon } from './Icon';
import { Text } from './Text';

export interface PhotoStripItem {
  key: string;
  uri: string;
  /** "Shop photo 2", "Your photo". */
  label: string;
}

export interface PhotoStripProps {
  /** The group's name for screen readers: "Gift photo". */
  label: string;
  items: readonly PhotoStripItem[];
  /** The picked photo's key, or null. */
  selected: string | null;
  onSelect: (key: string) => void;
  /** The first tile: "Upload", read as "Add your own photo". */
  uploadText: string;
  uploadLabel: string;
  onUpload: () => void;
  /** A second tile, "Paste", read as "Paste a copied picture"; left out where there's none. */
  paste?: { text: string; label: string; onPress: () => void };
  disabled?: boolean;
}

/**
 * Pick one photo (PhotoStrip README; OC-GiftAdd, spec 107): an Upload tile (dashed), a Paste tile when `paste` is given (spec 113), then 64 × 64
 * thumbnails in a row that scrolls; the picked one has a 3 px olive border and a ✓ badge. A radio
 * group for screen readers.
 */
export function PhotoStrip({ label, items, selected, onSelect, uploadText, uploadLabel, onUpload, paste, disabled }: PhotoStripProps) {
  const tiles = [{ icon: 'camera' as const, text: uploadText, label: uploadLabel, onPress: onUpload }, ...(paste ? [{ icon: 'paste' as const, ...paste }] : [])];
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} role="radiogroup" aria-label={label} contentContainerClassName="gap-8 px-20 py-2" className="-mx-20">
      {tiles.map((tile) => (
        <Pressable
          key={tile.icon}
          role="button"
          aria-label={tile.label}
          onPress={tile.onPress}
          disabled={disabled}
          className={cn('h-[64px] w-[64px] items-center justify-center gap-2 rounded-[14px] border-2 border-dashed border-line-strong active:bg-surface-soft', disabled && 'opacity-50', focusRing)}
        >
          <Icon name={tile.icon} size={20} />
          <Text size={11} weight="900">
            {tile.text}
          </Text>
        </Pressable>
      ))}
      {items.map((item) => {
        const on = item.key === selected;
        return (
          <Pressable
            key={item.key}
            role="radio"
            aria-checked={on}
            aria-label={item.label}
            onPress={() => onSelect(item.key)}
            disabled={disabled}
            className={cn('h-[64px] w-[64px] overflow-hidden rounded-[14px] bg-surface-soft', on ? 'border-[3px] border-olive' : 'border-2 border-transparent', focusRing)}
          >
            <Image source={{ uri: item.uri }} resizeMode="cover" aria-hidden className="h-full w-full" />
            {on ? (
              <View aria-hidden className="absolute right-4 top-4 h-[20px] w-[20px] items-center justify-center rounded-full bg-olive">
                <Icon name="check" size={13} color="onOlive" />
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}
