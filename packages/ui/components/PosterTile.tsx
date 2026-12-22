import { Image, View } from 'react-native';
import { IconButton } from './IconButton';
import { Text } from './Text';

export interface PosterTileProps {
  title: string;
  /** The year. */
  sub?: string;
  /** Its address; without one, the title's first letter on a soft tile. */
  poster: string | null;
  /** "Add Klaus to one of your lists". */
  addLabel: string;
  onAdd: () => void;
  /** Offline: the + is greyed. */
  disabled?: boolean;
}

/** A title in the wide poster grid (PosterTile README, spec 112): a 2:3 poster with a round + in its corner. */
export function PosterTile({ title, sub, poster, addLabel, onAdd, disabled }: PosterTileProps) {
  return (
    <View className="gap-6">
      <View className="overflow-hidden rounded-[10px] bg-surface-soft" style={{ aspectRatio: 2 / 3 }}>
        {poster ? (
          <Image source={{ uri: poster }} resizeMode="cover" aria-hidden className="h-full w-full" />
        ) : (
          <View aria-hidden className="h-full w-full items-center justify-center">
            <Text size={24} weight="900">
              {title.charAt(0).toUpperCase()}
            </Text>
          </View>
        )}
        <IconButton icon="plus" variant="round" label={addLabel} onPress={onAdd} disabled={disabled} className={`absolute bottom-6 right-6 h-[36px] w-[36px] ${disabled ? 'opacity-50' : ''}`} hitSlop={4} iconSize={18} />
      </View>
      <View>
        <Text size={14} weight="800" numberOfLines={2}>
          {title}
        </Text>
        {sub ? (
          <Text size={12} weight="700" color="ink-muted">
            {sub}
          </Text>
        ) : null}
      </View>
    </View>
  );
}
