import { useContext, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { dateLabel } from '@cocon/calendar';
import { formatPrice, giftListSettings, hasTag, keepsSurprise, listTags, type Tracker } from '@cocon/schemas';
import type { GiftActivity, StoredGift, StoredList } from '@cocon/data';
import { Button, Callout, GiftCard, IconButton, Pill, PillRow, PushedScreen, RowScroll, Text, TopBarHeading, theme, useLayoutTier } from '@cocon/ui';
import { giftPrice, sortGifts } from '../../lib/gifts';
import { followedBy } from '../../lib/list-sources';
import type { PhotoUrls } from '../../lib/recipe-photo';
import { publicLine } from '../../lib/lists';
import { getLanguage, strings } from '../../strings';
import { OfflineBanner } from '../sync/OfflineBanner';
import { GuestEditLine, type GuestEdit } from './GuestEditLine';
import { GiftItemSheet } from './GiftItemSheet';

const c = strings.lists.classic;
const g = strings.lists.gifts;

/** All, Still needed (gift list mode), or a tag (spec 113). */
type Filter = { kind: 'all' | 'open' } | { kind: 'tag'; tag: string };

export interface GiftListProps {
  /** Undefined while it loads; null when it's gone (deleted, or someone else's Only me list). */
  list: StoredList | null | undefined;
  /** How many families follow it, when it's public (spec 115). */
  followers?: number;
  /** Undefined while they load. */
  gifts: readonly StoredGift[] | undefined;
  /** Spec 108: guests' claims and chip-ins (who only once the date has passed or the list is closed, SC-003). */
  activity?: GiftActivity;
  failed?: boolean;
  onRetry?: () => void;
  /** Signed links to the gifts' photos, by path. */
  photoUrls: PhotoUrls;
  tracker: Tracker;
  /** The family's day, YYYY-MM-DD. */
  today: string;
  online: boolean;
  /** Left out beside the Lists column from 960 (spec 105 FR-015). */
  onBack?: () => void;
  /** Family lists only (spec 106 FR-004). */
  onShare?: () => void;
  onSettings: () => void;
  /** Spec 117: what a guest changed, with its Undo. */
  guestEdit?: GuestEdit | null;
  onAdd: () => void;
  /** Edit item and Delete item, in the sheet a tap on an item opens (spec 113 FR-010). */
  onEdit: (gift: StoredGift) => void;
  onDelete: (gift: StoredGift) => void;
}

/**
 * A wish list, the family's side (spec 107 FR-003, spec 113; OC-Gifts): "Wish list" or, in gift
 * list mode, "Gift list", the title, "{date} · {n} ideas", when the family learns who took what,
 * All · Still needed (gift list mode) · the tags, then the items as boxes (2 columns, 3 from 600, 4
 * beside the Lists column) or rows, most wanted first; "Add an item" fixed at the bottom. Who took a
 * gift (spec 108) never shows before the date or the list is closed (SC-003). Tapping an item opens
 * its sheet (GiftItemSheet). One the family follows (spec 115 FR-012): "Following · by Mia & Tom", and
 * nothing to add, change or share.
 */
export function GiftList({ list, followers, gifts, activity, failed, onRetry, photoUrls, tracker, today, online, onBack, onShare, onSettings, guestEdit, onAdd, onEdit, onDelete }: GiftListProps) {
  const { tier } = useLayoutTier();
  const bottomInset = useContext(SafeAreaInsetsContext)?.bottom ?? 0;
  const [filter, setFilter] = useState<Filter>({ kind: 'all' });
  // The item whose sheet shows; kept while the sheet closes.
  const [sheet, setSheet] = useState<{ id: string; open: boolean } | null>(null);
  // What to do once the sheet has gone (iOS can't open a screen while a sheet is closing).
  const next = useRef<(() => void) | null>(null);
  const closeSheet = (then: (() => void) | null = null) => {
    next.current = then;
    setSheet((s) => s && { ...s, open: false });
  };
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
  // Spec 108: a gift is taken by an active claim; chip-ins add up towards its price.
  const guests = settings.gift_mode ? activity : undefined;
  const claims = new Map((guests?.claims ?? []).map((c) => [c.gift_id, c]));
  const raised = new Map<string, number>();
  for (const c of guests?.chipIns ?? []) raised.set(c.gift_id, (raised.get(c.gift_id) ?? 0) + c.amount_cents);
  const funded = (gift: StoredGift) => gift.price_cents !== null && gift.price_cents > 0 && (raised.get(gift.id) ?? 0) >= gift.price_cents;
  const taken = (gifts ?? []).filter((x) => claims.has(x.id)).length;
  const line = [settings.gift_mode && settings.event_date ? dateLabel(settings.event_date) : null, gifts ? g.ideas(gifts.length) : null, taken > 0 ? g.taken(taken) : null, list ? publicLine(list, followers) : null]
    .filter(Boolean)
    .join(strings.lists.join);
  const tags = listTags(gifts ?? []);
  // A filter that's gone (its last item lost the tag, gift list mode went off) shows everything again.
  const active: Filter =
    (filter.kind === 'open' && !settings.gift_mode) || (filter.kind === 'tag' && !tags.some((t) => hasTag({ tags: [t] }, filter.tag))) ? { kind: 'all' } : filter;
  const shown = active.kind === 'open' ? sorted.filter((x) => !claims.has(x.id) && !funded(x)) : active.kind === 'tag' ? sorted.filter((x) => hasTag(x, active.tag)) : sorted;
  const columns = settings.layout === 'list' ? 1 : tier === 'compact' ? 2 : tier === 'medium' ? 3 : 4;
  const rows = Array.from({ length: Math.ceil(shown.length / columns) }, (_, i) => shown.slice(i * columns, i * columns + columns));
  const wide = tier !== 'compact';
  const takenLabel = (gift: StoredGift) => {
    const claim = claims.get(gift.id);
    if (!claim) return undefined;
    const first = claim.guest_name?.split(' ')[0];
    return first ? g.takenBy(first) : g.takenTag;
  };
  const progress = (gift: StoredGift) => {
    const got = raised.get(gift.id);
    if (!got || gift.price_cents === null) return undefined;
    const currency = gift.currency ?? 'USD';
    return g.chippedIn(formatPrice(got, currency, getLanguage()), formatPrice(gift.price_cents, currency, getLanguage()));
  };
  const card = (gift: StoredGift) => (
    <GiftCard
      layout={settings.layout === 'list' ? 'row' : 'box'}
      name={gift.name}
      shop={gift.shop_name}
      price={giftPrice(gift)}
      photoUri={gift.photo_path ? photoUrls[gift.photo_path] : undefined}
      mostWanted={gift.most_wanted ? g.mostWanted : undefined}
      taken={takenLabel(gift)}
      progress={progress(gift)}
      onPress={() => {
        next.current = null;
        setSheet({ id: gift.id, open: true });
      }}
    />
  );

  const picked = sheet ? gifts?.find((x) => x.id === sheet.id) : undefined;

  return (
    <View className="flex-1 bg-surface-page">
      <PushedScreen topBar={{ back, title: list.name, titleMode: 'onScroll', actions }}>
        <View className="w-full gap-16 self-center" style={wide ? { maxWidth: theme.layout.listBody } : undefined}>
          <OfflineBanner screen="list" tracker={tracker} />
          <TopBarHeading className="gap-4">
            <Text variant="overline" color="ink-muted" uppercase>
              {list.follows_source ? followedBy(list) : settings.gift_mode ? g.eyebrowGift : g.eyebrow}
            </Text>
            <Text variant="displayLg" role="heading" aria-level={1}>
              {list.name}
            </Text>
            {line ? (
              <Text size={15} weight="600" color="ink-muted">
                {line}
              </Text>
            ) : null}
            {guestEdit ? <GuestEditLine edit={guestEdit} online={online} /> : null}
          </TopBarHeading>
          {settings.gift_mode && settings.closed_at ? (
            <Callout variant="context" icon="view-only" text={g.closedNotice} />
          ) : keepsSurprise(settings, today) && settings.event_date ? (
            <Callout variant="context" icon="view-only" text={g.surprise(dateLabel(settings.event_date))} />
          ) : null}
          {gifts && gifts.length > 0 && (settings.gift_mode || tags.length > 0) ? (
            <RowScroll keyboardShouldPersistTaps="handled" className="-mx-20" contentContainerClassName="px-20">
              <PillRow wrap={false}>
                <Pill label={g.all} selected={active.kind === 'all'} onPress={() => setFilter({ kind: 'all' })} />
                {settings.gift_mode ? <Pill label={g.open} selected={active.kind === 'open'} onPress={() => setFilter({ kind: 'open' })} /> : null}
                {tags.map((tag) => (
                  <Pill key={tag} label={tag} selected={active.kind === 'tag' && hasTag({ tags: [tag] }, active.tag)} onPress={() => setFilter({ kind: 'tag', tag })} />
                ))}
              </PillRow>
            </RowScroll>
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
              {list.follows_source ? null : <Text color="ink-muted">{g.emptyBody}</Text>}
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
      {list.follows_source ? null : (
        <View className="bg-surface-page px-20 pt-12" style={{ paddingBottom: Math.max(12, bottomInset), boxShadow: theme.shadow.bar }}>
          <View className="w-full self-center" style={wide ? { maxWidth: theme.layout.listBody } : undefined}>
            <Button label={g.add} variant="olive" icon="plus" block onPress={onAdd} disabled={!online} />
          </View>
        </View>
      )}
      {picked ? (
        <GiftItemSheet
          gift={picked}
          visible={sheet?.open ?? false}
          photoUri={picked.photo_path ? photoUrls[picked.photo_path] : undefined}
          giftMode={settings.gift_mode}
          taken={takenLabel(picked)}
          progress={progress(picked)}
          online={online}
          onEdit={list.follows_source ? undefined : () => closeSheet(() => onEdit(picked))}
          onDelete={list.follows_source ? undefined : () => closeSheet(() => onDelete(picked))}
          onClose={() => closeSheet()}
          onDismissed={() => {
            next.current?.();
            next.current = null;
          }}
        />
      ) : null}
    </View>
  );
}
