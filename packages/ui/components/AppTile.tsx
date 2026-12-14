import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { cn, focusRing } from '../cn';
import { gutterFor, railInset, useLayoutTier } from '../layout';
import { theme } from '../theme';
import { Icon, type IconName } from './Icon';
import { IconTile } from './IconTile';
import { Text } from './Text';

export interface AppTileProps {
  icon: IconName;
  /** "Calendar". */
  name: string;
  /** Live: "3 today", "48 recipes", "None running"; none while it loads. */
  detail?: string;
  onPress: () => void;
  /** Spec 101: the Menu pane's tiles from 960: 64 tall, radius 18, padding 10, a bare 20 icon, name 14/900. */
  size?: 'md' | 'sm';
}

/** A part of the app in the Menu's Apps directory (AppTile README, spec 029). The whole tile is a link. */
export function AppTile({ icon, name, detail, onPress, size = 'md' }: AppTileProps) {
  const label = detail ? `${name}, ${detail}` : name;
  if (size === 'sm') {
    return (
      <Pressable role="link" aria-label={label} onPress={onPress} className={cn('min-h-[64px] flex-1 gap-4 rounded-[18px] bg-surface-card p-10 active:bg-surface-card-pressed', focusRing)}>
        <Icon name={icon} />
        <Text size={14} weight="900">
          {name}
        </Text>
        {detail ? (
          <Text size={13} weight="700" color="ink-muted">
            {detail}
          </Text>
        ) : null}
      </Pressable>
    );
  }
  return (
    <Pressable
      role="link"
      aria-label={label}
      onPress={onPress}
      className={cn('min-h-[118px] flex-1 gap-10 rounded-[22px] bg-surface-card px-12 py-14 active:bg-surface-card-pressed', focusRing)}
    >
      <IconTile icon={icon} tone="soft" size="lg" />
      <View>
        <Text size={16} weight="900">
          {name}
        </Text>
        {detail ? (
          <Text size={13} weight="700" color="ink-muted">
            {detail}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

/** A tile is never narrower than this; as many columns fit as can (Grid in the AppTile README). */
const TILE_MIN = 170;
const GAP = 10;

/**
 * Apps in as many columns as fit tiles 170 wide, at least 2 (2 on the phone, more from 600), gap 10,
 * wrapping to new rows. The columns are equal and fill the width, so the tiles line up as a table;
 * a short last row keeps its empty slots. Each slot is the same plain View, with or without a tile:
 * a Pressable beside an empty View took their flex differently on the web, so a lone tile came out
 * wider than the others.
 */
/**
 * `columns`: a fixed count (the Menu's 3 from compact, spec 100); otherwise as many as fit. `size`
 * `sm`: the Menu pane's small tiles (spec 101), 8 apart.
 */
export function AppGrid({ label, apps, columns: fixed, size = 'md' }: { label: string; apps: readonly (AppTileProps & { key: string })[]; columns?: number; size?: 'md' | 'sm' }) {
  const { tier, width } = useLayoutTier();
  // Until the grid is measured, the window less the rail and gutters (no jump on first paint).
  const [measured, setMeasured] = useState<number | null>(null);
  const available = measured ?? Math.min(width - railInset(tier), theme.layout.maxContent) - 2 * gutterFor(tier);
  const columns = fixed ?? Math.max(2, Math.floor((available + GAP) / (TILE_MIN + GAP)));
  const rows = Array.from({ length: Math.ceil(apps.length / columns) }, (_, i) => apps.slice(i * columns, i * columns + columns));
  return (
    <View role="navigation" aria-label={label} className={size === 'sm' ? 'gap-8' : 'gap-10'} onLayout={(e) => setMeasured(e.nativeEvent.layout.width)}>
      {rows.map((row) => (
        <View key={row.map((a) => a.key).join()} className={cn('flex-row', size === 'sm' ? 'gap-8' : 'gap-10')}>
          {Array.from({ length: columns }, (_, i) => {
            const app = row[i];
            return (
              <View key={app?.key ?? `empty-${i}`} className="flex-1 basis-0">
                {app ? <AppTile icon={app.icon} name={app.name} detail={app.detail} onPress={app.onPress} size={size} /> : null}
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}
