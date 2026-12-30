import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { dateLabel } from '@cocon/calendar';
import { formatPrice, hasTag, keepsSurprise, listTags, type SharedGift, type SharedGiftListResponse } from '@cocon/schemas';
import { Button, Callout, GiftCard, Icon, Pill, PillRow, PublicListScreen, RowScroll, Text, useLayoutTier } from '@cocon/ui';
import { endsText } from '../../lib/grocery-share';
import { getLanguage, strings } from '../../strings';

const v = strings.giftGuest;
const s = strings.sharedList;

export interface SharedGiftListProps {
  list: SharedGiftListResponse;
  use24h: boolean;
  /** Today, YYYY-MM-DD. */
  today: string;
  /** A gift tapped: its sheet, with what the guest can do with it (or why they can't). */
  onOpen: (gift: SharedGift) => void;
  /** Spec 117: "Add an item", on a wish list people can edit. */
  onAdd?: () => void;
}

/** FR-002: most wanted first, then in the list's order. */
const sorted = (gifts: readonly SharedGift[]) => [...gifts].map((g, i) => ({ g, i })).sort((a, b) => Number(b.g.most_wanted) - Number(a.g.most_wanted) || a.i - b.i).map((x) => x.g);

/** Chipped in up to its price: nothing left to give (the family's Still needed hides it too). */
export const funded = (gift: Pick<SharedGift, 'price_cents' | 'raised_cents'>) => gift.price_cents !== null && gift.raised_cents >= gift.price_cents;

/**
 * A shared gift list's guest page (spec 108 FR-002; OC-GiftGuest) on spec 106's public shell: the
 * event's date, a banner, the tags to filter by (spec 113), then the gifts as rows or boxes. Each gift opens its sheet (changed
 * 2026-12-18: no button on the card); the guest's own shows "You’re getting it", others' "Taken".
 */
export function SharedGiftList({ list, use24h, today, onOpen, onAdd }: SharedGiftListProps) {
  const { tier } = useLayoutTier();
  // Spec 113: the list's tags filter it, one at a time.
  const tags = useMemo(() => listTags(list.gifts), [list.gifts]);
  const [picked, setPicked] = useState<string | null>(null);
  const tag = picked !== null && tags.some((t) => hasTag({ tags: [t] }, picked)) ? picked : null;
  const gifts = useMemo(() => sorted(tag === null ? list.gifts : list.gifts.filter((g) => hasTag(g, tag))), [list.gifts, tag]);
  // The banner says "Gabriel and Eva" (OC-GiftGuest); the sheet's notes "Gabriel & Eva".
  const family = list.shared_by.length > 0 ? v.apps(list.shared_by) : v.family(list.shared_by);
  const language = getLanguage();
  const money = (cents: number, currency: string | null) => formatPrice(cents, currency ?? 'USD', language);
  const ends = endsText(list.expires_at, { endsToday: s.untilToday, endsOn: s.untilOn }, use24h);
  const boxes = list.layout === 'boxes';
  const columns = boxes ? (tier === 'compact' ? 2 : 3) : 1;
  const rows = Array.from({ length: Math.ceil(gifts.length / columns) }, (_, i) => gifts.slice(i * columns, i * columns + columns));
  const banner = list.closed ? v.closedBanner(family) : list.can_edit && keepsSurprise({ ...list, closed_at: null }, today) ? v.banner(family) : null;

  // Spec 117 (OC-SharedWishEdit): items are added and changed, never taken.
  const edit = list.access === 'edit';

  const footer = (gift: SharedGift) =>
    gift.mine ? (
      <View className="mt-4 flex-row items-center gap-6">
        <Icon name="check" size={16} color="oliveDeep" />
        <Text size={15} weight="900" color="olive-deep">
          {gift.mine === 'chipping' ? v.chipping : v.yours}
        </Text>
      </View>
    ) : undefined;

  return (
    <PublicListScreen
      eyebrow={s.sharedBy(list.shared_by)}
      tag={edit ? s.canEdit : list.closed ? v.closedTag : list.can_edit ? undefined : s.viewOnly}
      title={list.name}
      sub={list.event_date ? dateLabel(list.event_date, 'long') : edit ? s.items(list.gifts.length) : undefined}
      footer={s.footer(!list.can_edit && !edit, ends)}
      bar={edit ? <Button label={strings.lists.gifts.add} variant="olive" icon="plus" block onPress={onAdd} /> : undefined}
    >
      {banner ? <Callout variant="context" icon="gift" text={banner} /> : null}
      {tags.length > 0 ? (
        <RowScroll keyboardShouldPersistTaps="handled" className="-mx-20" contentContainerClassName="px-20">
          <PillRow wrap={false}>
            <Pill label={strings.lists.gifts.all} selected={tag === null} onPress={() => setPicked(null)} />
            {tags.map((t) => (
              <Pill key={t} label={t} selected={tag !== null && hasTag({ tags: [t] }, tag)} onPress={() => setPicked(t)} />
            ))}
          </PillRow>
        </RowScroll>
      ) : null}
      {gifts.length === 0 ? (
        <Text color="ink-muted">{v.empty}</Text>
      ) : (
        <View role="list" className={boxes ? 'gap-12' : 'gap-10'}>
          {rows.map((row, i) => (
            <View key={i} className="flex-row gap-12">
              {row.map((gift) => {
                const showRaised = gift.raised_cents > 0 && gift.price_cents !== null && !funded(gift);
                const others = !gift.mine && (gift.taken || funded(gift));
                return (
                  <View key={gift.id} role="listitem" className={others ? 'min-w-0 flex-1 opacity-dimmed' : 'min-w-0 flex-1'}>
                    <GiftCard
                      layout={boxes ? 'box' : 'row'}
                      name={gift.name}
                      shop={gift.shop_name ?? (gift.shop_url ? new URL(gift.shop_url).hostname.replace(/^www\./, '') : null)}
                      price={gift.price_cents !== null ? money(gift.price_cents, gift.currency) : null}
                      photoUri={gift.photo ?? undefined}
                      mostWanted={gift.most_wanted ? strings.lists.gifts.mostWanted : undefined}
                      taken={others ? (gift.taken_by ? v.takenBy(gift.taken_by) : v.taken) : undefined}
                      raised={showRaised && gift.price_cents ? gift.raised_cents / gift.price_cents : undefined}
                      progress={showRaised && gift.price_cents !== null ? v.raised(money(gift.raised_cents, gift.currency), money(gift.price_cents, gift.currency)) : undefined}
                      footer={footer(gift)}
                      onPress={() => onOpen(gift)}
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
