import { Image, Pressable, View } from 'react-native';
import { cn, focusRing } from '../cn';
import { Icon } from './Icon';
import { Tag } from './Tag';
import { Text } from './Text';

export interface ListCardProps {
  name: string;
  /** "holly_jolly · Trakt · 36 titles · ♥ 2.4k". */
  meta: string;
  /** The meta as a screen reader says it, when it has a symbol ("2.4k likes"). */
  metaLabel?: string;
  /** Poster addresses, the first five at most; without any, the name's first letter on a soft tile. */
  posters: readonly string[];
  /** Spec 115: recipes' and wishes' photos are square; posters (the default) 2:3. */
  shape?: 'poster' | 'square';
  /** `tile` with square photos: as tall as posters, when a card with posters shares its row. */
  besidePosters?: boolean;
  /** "Following", on sage. */
  tag?: string;
  /**
   * `tile`: a fan of posters over the name (For the season). `row`: three overlapping posters, the
   * name and a chevron (Popular). `compact`: one poster (from 600, and the column from 960).
   */
  layout: 'tile' | 'row' | 'compact';
  /** `tile` only: its width in a sideways row; it fills its column otherwise. */
  width?: number;
  /** The list open beside it from 960: a 2 px olive outline, `aria-current="page"`. */
  selected?: boolean;
  onPress: () => void;
}

type Size = { width: number; height: number; borderRadius: number };
const POSTER = { tile: { width: 52, height: 78, borderRadius: 8 }, row: { width: 40, height: 60, borderRadius: 8 }, compact: { width: 44, height: 66, borderRadius: 8 } } as const;
const SQUARE = { tile: { width: 58, height: 58, borderRadius: 12 }, row: { width: 48, height: 48, borderRadius: 10 }, compact: { width: 56, height: 56, borderRadius: 14 } } as const;
/** How far each one of a row's fan shows from under the next. */
const FAN = { poster: 17, square: 13 } as const;

function PosterThumb({ uri, letter, size, className }: { uri?: string; letter?: string; size: Size; className?: string }) {
  if (uri) return <Image source={{ uri }} resizeMode="cover" style={size} className={cn('shrink bg-surface-soft', className)} />;
  return (
    <View style={size} className={cn('items-center justify-center bg-surface-soft', className)}>
      <Text size={16} weight="900">
        {letter ?? ''}
      </Text>
    </View>
  );
}

/** A list made by someone else, before opening it (ListCard README, specs 112 and 115). */
export function ListCard({ name, meta, metaLabel, posters, shape = 'poster', besidePosters, tag, layout, width, selected, onPress }: ListCardProps) {
  const size: Size = (shape === 'square' ? SQUARE : POSTER)[layout];
  const letter = name.charAt(0).toUpperCase();
  const words = (
    <View className={cn('gap-4', layout !== 'tile' && 'min-w-0 flex-1')}>
      <Text size={16} weight="900" numberOfLines={2}>
        {name}
      </Text>
      <Text size={13} weight="700" color="ink-muted" numberOfLines={2}>
        {meta}
      </Text>
      {tag ? <Tag label={tag} tone="sage" className="self-start" /> : null}
    </View>
  );
  return (
    <Pressable
      role="link"
      aria-label={[name, metaLabel ?? meta, tag].filter(Boolean).join(', ')}
      aria-current={selected ? 'page' : undefined}
      onPress={onPress}
      className={cn(
        'rounded-xl border-2 bg-surface-card active:bg-surface-card-pressed',
        selected ? 'border-olive' : 'border-surface-card',
        layout === 'tile' ? 'gap-10 p-12' : 'flex-row items-center gap-12 p-10',
        focusRing,
      )}
      style={width ? { width } : undefined}
    >
      {layout === 'tile' ? (
        <View aria-hidden className="flex-row items-end gap-6 overflow-hidden" style={{ height: besidePosters ? POSTER.tile.height : size.height }}>
          {posters.length > 0 ? posters.slice(0, width ? 4 : 5).map((uri, i) => <PosterThumb key={i} uri={uri} size={size} />) : <PosterThumb letter={letter} size={size} />}
        </View>
      ) : layout === 'row' && posters.length > 1 ? (
        <View aria-hidden style={{ width: size.width + FAN[shape] * (Math.min(posters.length, 3) - 1), height: size.height + 6 }}>
          {posters
            .slice(0, 3)
            .reverse()
            .map((uri, i, fan) => (
              // The first poster is on top, at the right end of the fan.
              <View key={i} className="absolute overflow-hidden border-l-2 border-surface-card" style={{ left: FAN[shape] * i, borderRadius: size.borderRadius, top: 3 * (fan.length - 1 - i) }}>
                <PosterThumb uri={uri} size={size} />
              </View>
            ))}
        </View>
      ) : (
        <View aria-hidden>
          <PosterThumb uri={posters[0]} letter={letter} size={size} />
        </View>
      )}
      {words}
      {layout === 'row' ? <Icon name="chevron-right" size={18} color="inkMuted" /> : null}
    </Pressable>
  );
}
