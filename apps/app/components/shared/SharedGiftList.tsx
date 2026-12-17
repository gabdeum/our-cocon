import { useMemo } from 'react';
import { View } from 'react-native';
import { dateLabel } from '@cocon/calendar';
import { formatPrice, type SharedGift, type SharedGiftListResponse } from '@cocon/schemas';
import { Button, Callout, GiftCard, Icon, Link, PublicListScreen, Text, useLayoutTier } from '@cocon/ui';
import { endsText } from '../../lib/grocery-share';
import { getLanguage, strings } from '../../strings';
import { giveKind } from './GiftGiveSheet';

const v = strings.giftGuest;
const s = strings.sharedList;

export interface SharedGiftListProps {
  frame: { address: string; addressLabel: string };
  list: SharedGiftListResponse;
  use24h: boolean;
  /** A gift's button: the sheet for cases 1–3, or (case 4) marked at once. */
  onGive: (gift: SharedGift) => void;
  onUndo: (gift: SharedGift) => void;
  /** A gift being written right now: its button waits. */
  pending: string | null;
}

/** FR-002: most wanted first, then in the list's order. */
const sorted = (gifts: readonly SharedGift[]) => [...gifts].map((g, i) => ({ g, i })).sort((a, b) => Number(b.g.most_wanted) - Number(a.g.most_wanted) || a.i - b.i).map((x) => x.g);

/**
 * A shared gift list's guest page (spec 108 FR-002; OC-GiftGuest) on spec 106's public shell: the
 * event's date, a banner, then the gifts as boxes or rows, each with its button: "I’m getting this",
 * "Buy or chip in" or "Chip in"; the guest's own as "You’re getting it · Undo"; others' as Taken.
 */
export function SharedGiftList({ frame, list, use24h, onGive, onUndo, pending }: SharedGiftListProps) {
  const { tier } = useLayoutTier();
  const gifts = useMemo(() => sorted(list.gifts), [list.gifts]);
  // The banner says "Gabriel and Eva" (OC-GiftGuest); the sheet's notes "Gabriel & Eva".
  const family = list.shared_by.length > 0 ? v.apps(list.shared_by) : v.family(list.shared_by);
  const chipIn = list.ways.length > 0;
  const language = getLanguage();
  const money = (cents: number, currency: string | null) => formatPrice(cents, currency ?? 'USD', language);
  const ends = endsText(list.expires_at, { endsToday: s.untilToday, endsOn: s.untilOn }, use24h);
  const boxes = list.layout === 'boxes';
  const columns = boxes ? (tier === 'compact' ? 2 : 3) : 1;
  const rows = Array.from({ length: Math.ceil(gifts.length / columns) }, (_, i) => gifts.slice(i * columns, i * columns + columns));

  const footer = (gift: SharedGift) => {
    if (gift.mine) {
      return boxes ? (
        <Button label={v.yoursUndo} aria-label={v.undoLabel(gift.name)} variant="soft" size="compact" block className="mt-4" disabled={pending === gift.id} onPress={() => onUndo(gift)} />
      ) : (
        <View className="mt-4 flex-row flex-wrap items-center gap-10">
          <View className="flex-row items-center gap-6">
            <Icon name="check" size={16} color="oliveDeep" />
            <Text size={15} weight="900" color="olive-deep">
              {v.yours}
            </Text>
          </View>
          <Link label={v.undo} aria-label={v.undoLabel(gift.name)} onPress={() => onUndo(gift)} />
        </View>
      );
    }
    // Chipped in up to its price: nothing left to give (the family's Still needed hides it too).
    const funded = gift.price_cents !== null && gift.raised_cents >= gift.price_cents;
    if (gift.taken || funded) {
      return (
        <Text size={boxes ? 14 : 15} weight="800" color="ink-muted" className="mt-4">
          {gift.taken_by ? v.takenBy(gift.taken_by) : v.taken}
        </Text>
      );
    }
    if (!list.can_edit) return null;
    const kind = giveKind(gift);
    const label = gift.case === 1 || gift.case === 4 ? v.getting : kind === 'both' ? v.buyOrChip : v.chipIn;
    return <Button label={label} variant="olive" size="compact" block={boxes} className={boxes ? 'mt-4' : 'mt-4 self-start'} disabled={pending === gift.id} onPress={() => onGive(gift)} />;
  };

  return (
    <PublicListScreen
      {...frame}
      eyebrow={s.sharedBy(list.shared_by)}
      tag={list.can_edit ? undefined : s.viewOnly}
      title={list.name}
      sub={list.event_date ? dateLabel(list.event_date, 'long') : undefined}
      footer={s.footer(!list.can_edit, ends)}
    >
      {list.can_edit ? <Callout variant="context" icon="gift" text={chipIn ? v.bannerChip(family, list.surprise) : v.bannerBuy(family, list.surprise)} /> : null}
      {gifts.length === 0 ? (
        <Text color="ink-muted">{v.empty}</Text>
      ) : (
        <View role="list" className={boxes ? 'gap-12' : 'gap-10'}>
          {rows.map((row, i) => (
            <View key={i} className="flex-row gap-12">
              {row.map((gift) => {
                const showRaised = gift.raised_cents > 0 && gift.price_cents !== null && !gift.taken;
                return (
                  <View key={gift.id} role="listitem" className={gift.taken && !gift.mine ? 'min-w-0 flex-1 opacity-dimmed' : 'min-w-0 flex-1'}>
                    <GiftCard
                      layout={boxes ? 'box' : 'row'}
                      name={gift.name}
                      shop={gift.shop_name ?? (gift.shop_url ? new URL(gift.shop_url).hostname.replace(/^www\./, '') : null)}
                      price={gift.price_cents !== null ? money(gift.price_cents, gift.currency) : null}
                      photoUri={gift.photo ?? undefined}
                      mostWanted={gift.most_wanted ? strings.lists.gifts.mostWanted : undefined}
                      raised={showRaised && gift.price_cents ? gift.raised_cents / gift.price_cents : undefined}
                      progress={showRaised && gift.price_cents !== null ? v.raised(money(gift.raised_cents, gift.currency), money(gift.price_cents, gift.currency)) : undefined}
                      footer={footer(gift)}
                    />
                  </View>
                );
              })}
              {Array.from({ length: columns - row.length }, (_, k) => (
                <View key={`pad-${k}`} className="flex-1" />
              ))}
            </View>
          ))}
        </View>
      )}
    </PublicListScreen>
  );
}
