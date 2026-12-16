import { useContext, useMemo, useState } from 'react';
import { View } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { dateLabel } from '@cocon/calendar';
import { giftListSettings, type Tracker } from '@cocon/schemas';
import type { StoredGift, StoredList } from '@cocon/data';
import { Button, Callout, GiftCard, IconButton, Pill, PillRow, PushedScreen, Text, TopBarHeading, theme, useLayoutTier } from '@cocon/ui';
import { giftPrice, sortGifts } from '../../lib/gifts';
import type { PhotoUrls } from '../../lib/recipe-photo';
import { strings } from '../../strings';
import { OfflineBanner } from '../sync/OfflineBanner';

const c = strings.lists.classic;
const g = strings.lists.gifts;

type Filter = 'all' | 'open';

export interface GiftListProps {
  /** Undefined while it loads; null when it's gone (deleted, or someone else's Only me list). */
  list: StoredList | null | undefined;
  /** Undefined while they load. */
  gifts: readonly StoredGift[] | undefined;
  failed?: boolean;
  onRetry?: () => void;
  /** Signed links to the gifts' photos, by path. */
  photoUrls: PhotoUrls;
  tracker: Tracker;
  online: boolean;
  /** Left out beside the Lists column from 960 (spec 105 FR-015). */
  onBack?: () => void;
  /** Family lists only (spec 106 FR-004). */
  onShare?: () => void;
  onSettings: () => void;
  onAdd: () => void;
  onOpen: (gift: StoredGift) => void;
}

/**
 * A gift list, the family's side (spec 107 FR-003; OC-Gifts): "Gift ideas", the title, "{date} ·
 * {n} ideas", the Surprise callout, All · Still needed, then the gifts as boxes (2 columns, 3 from
 * 600, 4 beside the Lists column) or rows, most wanted first; "Add a gift" fixed at the bottom.
 * Who took a gift (spec 108) never shows while Surprise mode is on (SC-003).
 */
export function GiftList({ list, gifts, failed, onRetry, photoUrls, tracker, online, onBack, onShare, onSettings, onAdd, onOpen }: GiftListProps) {
  const { tier } = useLayoutTier();
  const bottomInset = useContext(SafeAreaInsetsContext)?.bottom ?? 0;
  const [filter, setFilter] = useState<Filter>('all');
  const sorted = useMemo(() => sortGifts(gifts ?? []), [gifts]);

  const back = onBack ? { label: c.back, onPress: onBack } : undefined;
  const actions = (
    <>
      {onShare && list ? <IconButton icon="share" label={c.share(list.name)} variant="round" onPress={onShare} /> : null}
      <IconButton icon="settings" label={c.settings} variant="round" onPress={onSettings} disabled={!list || !online} />
    </>
  );

  if (list === undefined || list === null) {
    return (
      <PushedScreen topBar={{ back, titleMode: 'onScroll' }}>
        {list === null ? (
          <View className="gap-6">
            <Text size={17} weight="900">
              {c.notFound}
            </Text>
            <Text color="ink-muted">{c.notFoundBody}</Text>
          </View>
        ) : (
          <View role="progressbar" aria-label={c.loading} aria-busy className="h-control-md" />
        )}
      </PushedScreen>
    );
  }

  const settings = giftListSettings(list.settings);
  // Nothing is taken before spec 108's claims exist.
  const taken = 0;
  const line = [settings.event_date ? dateLabel(settings.event_date) : null, gifts ? g.ideas(gifts.length) : null, taken > 0 ? g.taken(taken) : null]
    .filter(Boolean)
    .join(strings.lists.join);
  // Nothing is taken before spec 108, so Still needed shows every gift for now.
  const shown = sorted;
  const columns = settings.layout === 'list' ? 1 : tier === 'compact' ? 2 : tier === 'medium' ? 3 : 4;
  const rows = Array.from({ length: Math.ceil(shown.length / columns) }, (_, i) => shown.slice(i * columns, i * columns + columns));
  const wide = tier !== 'compact';
  const card = (gift: StoredGift) => (
    <GiftCard
      layout={settings.layout === 'list' ? 'row' : 'box'}
      name={gift.name}
      shop={gift.shop_name}
      price={giftPrice(gift)}
      photoUri={gift.photo_path ? photoUrls[gift.photo_path] : undefined}
      mostWanted={gift.most_wanted ? g.mostWanted : undefined}
      onPress={() => onOpen(gift)}
    />
  );

  return (
    <View className="flex-1 bg-surface-page">
      <PushedScreen topBar={{ back, title: list.name, titleMode: 'onScroll', actions }}>
        <View className="w-full gap-16 self-center" style={wide ? { maxWidth: theme.layout.listBody } : undefined}>
          <OfflineBanner screen="list" tracker={tracker} />
          <TopBarHeading className="gap-4">
            <Text variant="overline" color="ink-muted" uppercase>
              {g.eyebrow}
            </Text>
            <Text variant="displayLg" role="heading" aria-level={1}>
              {list.name}
            </Text>
            {line ? (
              <Text size={15} weight="600" color="ink-muted">
                {line}
              </Text>
            ) : null}
          </TopBarHeading>
          {settings.surprise ? <Callout variant="context" icon="view-only" text={g.surprise} /> : null}
          {gifts && gifts.length > 0 ? (
            <PillRow wrap={false}>
              <Pill label={g.all} selected={filter === 'all'} onPress={() => setFilter('all')} />
              <Pill label={g.open} selected={filter === 'open'} onPress={() => setFilter('open')} />
            </PillRow>
          ) : null}
          {gifts === undefined ? (
            failed ? (
              <View className="gap-12">
                <Text color="ink-muted">{g.loadFailed}</Text>
                <Button label={g.retry} variant="soft" size="sm" icon="retry" onPress={onRetry} />
              </View>
            ) : (
              <View role="progressbar" aria-label={g.loading} aria-busy className="h-control-md" />
            )
          ) : gifts.length === 0 ? (
            <View className="gap-6">
              <Text size={17} weight="900">
                {g.empty}
              </Text>
              <Text color="ink-muted">{g.emptyBody}</Text>
            </View>
          ) : shown.length === 0 ? (
            <Text color="ink-muted">{g.allTaken}</Text>
          ) : (
            <View role="list" className={settings.layout === 'list' ? 'gap-10' : 'gap-12'}>
              {rows.map((row, i) => (
                <View key={i} className="flex-row gap-12">
                  {row.map((gift) => (
                    <View key={gift.id} role="listitem" className="min-w-0 flex-1">
                      {card(gift)}
                    </View>
                  ))}
                  {Array.from({ length: columns - row.length }, (_, k) => (
                    <View key={`pad-${k}`} className="flex-1" />
                  ))}
                </View>
              ))}
            </View>
          )}
        </View>
      </PushedScreen>
      <View className="bg-surface-page px-20 pt-12" style={{ paddingBottom: Math.max(12, bottomInset), boxShadow: theme.shadow.bar }}>
        <View className="w-full self-center" style={wide ? { maxWidth: theme.layout.listBody } : undefined}>
          <Button label={g.add} variant="olive" icon="plus" block onPress={onAdd} disabled={!online} />
        </View>
      </View>
    </View>
  );
}
