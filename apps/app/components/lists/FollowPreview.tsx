import { useState, type ReactNode } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { hasTag, listTags, posterUrl, titleKey, type PublicGiftRow, type PublicRecipeRow, type SourceListPage, type TitleDetails, type Tracker } from '@cocon/schemas';
import { Button, Icon, IconButton, Link, ListRowSkeleton, Pill, PillRow, PosterTile, PublicItemRow, PushedScreen, RowScroll, Text, TopBarHeading, cn, focusRing, theme } from '@cocon/ui';
import { giftPrice } from '../../lib/gifts';
import { madeByLine, pageMeta, type InLists, type OurRecipe, type SourceFailure } from '../../lib/list-sources';
import { formatTotalTime } from '../../lib/recipe-format';
import { fullPhotoUrl } from '../../lib/recipe-photo';
import { strings } from '../../strings';
import { OfflineBanner } from '../sync/OfflineBanner';
import { shopLabel } from '../shared/GiftGiveSheet';
import { Poster } from './MovieList';

const f = strings.lists.follow;
const kinds = strings.lists.movies.kind;
const tones = ['peach', 'honey', 'sage'] as const;

export interface FollowPreviewProps {
  /** The list and its items shown so far (50 more at a time); undefined while it loads. */
  page: SourceListPage | undefined;
  /** How many are still to load ("+ {n} more"). */
  left: number;
  failure: SourceFailure | null;
  onRetry: () => void;
  /** Left out beside the column from 960. */
  onBack?: () => void;
  /** A movie list: titles the family already has, by `titleKey`. */
  inLists: InLists;
  /** A recipe list (spec 115 FR-009): which of its recipes we have, by their id there; the ones being saved. */
  ourRecipes: ReadonlyMap<string, OurRecipe>;
  saving: ReadonlySet<string>;
  onOpenRecipe: (id: string) => void;
  onSaveRecipe: (recipe: PublicRecipeRow) => void;
  /** A wish list: Add to…, and an item at its shop. */
  onAddItem: (item: PublicGiftRow) => void;
  onOpenShop: (url: string) => void;
  followed: boolean;
  /** The write under way: its button is busy. */
  busy: 'follow' | 'copy' | null;
  loadingMore: boolean;
  online: boolean;
  now: number;
  tracker: Tracker;
  onFollow: () => void;
  onCopy: () => void;
  onOpenFollowed: () => void;
  onAdd: (title: TitleDetails) => void;
  onMore: () => void;
  onReport: () => void;
  /** Spec 115 FR-015: "Hide {maker}’s lists". Not for Trakt. */
  onHide?: () => void;
  /** From 960: the poster grid, in the panel beside the column. */
  wide?: boolean;
}

/** "1 h 45 · Serves 8". */
export const recipeLine = (r: PublicRecipeRow) => [r.total_minutes ? formatTotalTime(r.total_minutes) : null, strings.recipe.serves(r.serves)].filter(Boolean).join(strings.lists.join);
const itemLine = (g: PublicGiftRow) => [giftPrice(g), g.shop_name ?? (g.shop_url ? shopLabel(g) : null)].filter(Boolean).join(strings.lists.join);

/** FR-014: 6 posters a row; fewer in a narrow panel, where they would be too small to read. */
export function gridColumns(windowWidth: number): number {
  const panel = windowWidth - theme.layout.rail - theme.layout.followList;
  return panel >= 640 ? 6 : panel >= 520 ? 4 : 3;
}

/**
 * A list before following it (spec 112 FR-005, spec 115 FR-009; OC-MovieListFollowPreview,
 * OC-RecipeListFollowPreview, OC-WishListFollowPreview; from 960 the right side of OC-ListsFollow-Wide):
 * who made it, Follow and Make a copy, what's in it with a + each, Report and Hide.
 */
export function FollowPreview({ page, left, failure, onRetry, onBack, inLists, ourRecipes, saving, onOpenRecipe, onSaveRecipe, onAddItem, onOpenShop, followed, busy, loadingMore, online, now, tracker, onFollow, onCopy, onOpenFollowed, onAdd, onMore, onReport, onHide, wide }: FollowPreviewProps) {
  const { width } = useWindowDimensions();
  const [tag, setTag] = useState<string | null>(null);
  const back = onBack ? { label: f.back, onPress: onBack } : undefined;
  if (!page || failure) {
    return (
      <PushedScreen topBar={back ? { back, titleMode: 'onScroll' } : undefined}>
        <OfflineBanner screen="list" tracker={tracker} />
        {failure ? (
          <View className="items-start gap-12">
            <Text size={17} weight="900" aria-live="polite">
              {failure === 'not_found' ? f.gone : failure === 'too_many' ? f.tooMany : f.loadFailed}
            </Text>
            {failure === 'not_found' ? null : <Button label={f.retry} variant="soft" size="sm" icon="retry" onPress={onRetry} />}
          </View>
        ) : (
          <View role="progressbar" aria-label={f.loading} aria-busy>
            <ListRowSkeleton count={4} />
          </View>
        )}
      </PushedScreen>
    );
  }
  const { list } = page;
  const saved = page.type === 'recipe' ? page.all.filter((id) => ourRecipes.get(id)?.saved).length : 0;
  const have = saved > 0 ? f.alreadyRecipes(saved) : inLists.size > 0 ? f.already(inLists.size) : null;
  const columns = gridColumns(width);

  const row = (t: TitleDetails, last: boolean) => {
    const mine = inLists.get(titleKey(t));
    return (
      <View className={cn('flex-row items-center gap-12 py-10', !last && 'border-b-[1.5px] border-line')}>
        <Poster path={t.poster_path} title={t.title} width={44} />
        <View className="min-w-0 flex-1">
          <Text size={16} weight="900" numberOfLines={2}>
            {t.title}
          </Text>
          <Text size={13} weight="600" color="ink-muted">
            {[t.year ? String(t.year) : null, kinds[t.kind], t.genres[0]].filter(Boolean).join(strings.lists.join)}
          </Text>
          {mine ? (
            <Text size={13} weight="800" color="olive-deep">
              {mine.watched ? f.inListWatched(mine.list) : f.inList(mine.list)}
            </Text>
          ) : null}
        </View>
        <IconButton icon="plus" variant="soft" label={f.addToLists(t.title)} disabled={!online} className={online ? undefined : 'opacity-50'} onPress={() => onAdd(t)} />
      </View>
    );
  };

  // Spec 115: a recipe or an item, as a row of one card, or a card of its own from 960.
  const recipeRow = (r: PublicRecipeRow, i: number, last: boolean) => {
    const mine = ourRecipes.get(r.id)?.saved;
    return (
      <PublicItemRow
        kind="recipe"
        card={wide}
        last={last}
        name={r.name}
        meta={recipeLine(r)}
        note={mine ? f.inOurRecipes : undefined}
        photoUri={r.photo ? fullPhotoUrl(r.photo) : undefined}
        tone={tones[i % tones.length]}
        onPress={() => onOpenRecipe(r.id)}
        saved={mine ? f.savedRecipe(r.name) : undefined}
        add={{ label: f.saveRecipe(r.name), onPress: () => onSaveRecipe(r), disabled: !online, busy: saving.has(r.id) }}
      />
    );
  };
  const giftRow = (g: PublicGiftRow, i: number, last: boolean) => {
    const url = g.shop_url;
    return (
      <PublicItemRow
        kind="gift"
        card={wide}
        last={last}
        name={g.name}
        meta={itemLine(g) || undefined}
        photoUri={g.photo ? fullPhotoUrl(g.photo) : undefined}
        tone={tones[i % tones.length]}
        onPress={url ? () => onOpenShop(url) : undefined}
        add={{ label: f.addToWishLists(g.name), onPress: () => onAddItem(g), disabled: !online }}
      />
    );
  };
  const tags = page.type === 'gift' ? listTags(page.items) : [];
  const picked = tag !== null && tags.includes(tag) ? tag : null;
  const gifts = page.type === 'gift' ? page.items.filter((g) => picked === null || hasTag(g, picked)) : [];
  const rows: { key: string; node: ReactNode }[] =
    page.type === 'movie'
      ? page.items.map((t, i) => ({ key: titleKey(t), node: row(t, i === page.items.length - 1) }))
      : page.type === 'recipe'
        ? page.items.map((r, i) => ({ key: r.id, node: recipeRow(r, i, i === page.items.length - 1) }))
        : gifts.map((g, i) => ({ key: g.id, node: giftRow(g, i, i === gifts.length - 1) }));

  return (
    <PushedScreen topBar={back ? { back, title: list.name, titleMode: 'onScroll' } : undefined}>
      <OfflineBanner screen="list" tracker={tracker} />
      <TopBarHeading className="gap-6">
        <Text variant="overline" color="ink-muted" uppercase>
          {madeByLine(list)}
        </Text>
        <Text variant="displayLg" role="heading" aria-level={1}>
          {list.name}
        </Text>
        <Text size={14} weight="700" color="ink-muted">
          {[pageMeta(list, now), wide ? have : null].filter(Boolean).join(strings.lists.join)}
        </Text>
        {list.about ? (
          <Text size={15} weight="600" numberOfLines={3}>
            {list.about}
          </Text>
        ) : null}
      </TopBarHeading>
      {followed ? (
        <View className="min-h-control-md flex-row items-center gap-10 rounded-lg bg-sage px-14" role="status">
          <Icon name="check" size={20} color="oliveDeep" />
          <Text size={15} weight="800" className="min-w-0 flex-1">
            {f.followed}
          </Text>
          <Pressable role="link" onPress={onOpenFollowed} className={cn('min-h-touch-min justify-center rounded-md px-4', focusRing)}>
            <Text size={15} weight="900" color="olive-deep">
              {f.open}
            </Text>
          </Pressable>
        </View>
      ) : (
        <View className="gap-8">
          <View className="flex-row flex-wrap gap-8">
            <View className={wide ? undefined : 'min-w-0 flex-1'}>
              <Button label={f.follow} variant="olive" size="pair" icon="plus" block={!wide} onPress={onFollow} busy={busy === 'follow'} disabled={!online || busy !== null} />
            </View>
            <View className={wide ? undefined : 'min-w-0 flex-1'}>
              <Button label={f.copy} variant="soft" size="pair" icon="copy" block={!wide} onPress={onCopy} busy={busy === 'copy'} disabled={!online || busy !== null} />
            </View>
          </View>
          <Text size={13} weight="600" color="ink-muted">
            {list.type === 'recipe' ? f.hintRecipes : f.hint(list.maker ?? f.source[list.source])}
          </Text>
        </View>
      )}
      {tags.length > 0 ? (
        <RowScroll keyboardShouldPersistTaps="handled" className="-mx-20" contentContainerClassName="px-20">
          <PillRow wrap={false} label={strings.lists.filtersLabel}>
            <Pill label={strings.lists.gifts.all} selected={picked === null} onPress={() => setTag(null)} />
            {tags.map((x) => (
              <Pill key={x} label={x} selected={picked === x} onPress={() => setTag(x)} />
            ))}
          </PillRow>
        </RowScroll>
      ) : null}
      {wide && page.type === 'movie' ? (
        <View role="list" className="-mx-8 flex-row flex-wrap gap-y-16">
          {page.items.map((t) => (
            <View key={titleKey(t)} role="listitem" className="px-8" style={{ width: `${100 / columns}%` }}>
              <PosterTile title={t.title} sub={t.year ? String(t.year) : undefined} poster={t.poster_path ? posterUrl(t.poster_path, 'w342') : null} addLabel={f.addToLists(t.title)} disabled={!online} onAdd={() => onAdd(t)} />
            </View>
          ))}
        </View>
      ) : wide ? (
        <View role="list" className="gap-12">
          {Array.from({ length: Math.ceil(rows.length / 2) }, (_, i) => rows.slice(i * 2, i * 2 + 2)).map((pair) => (
            <View key={pair[0]?.key} className="flex-row items-start gap-12">
              {pair.map((r) => (
                <View key={r.key} role="listitem" className="min-w-0 flex-1">
                  {r.node}
                </View>
              ))}
              {pair.length < 2 ? <View className="flex-1" /> : null}
            </View>
          ))}
        </View>
      ) : (
        <View className="gap-8">
          <View className="flex-row items-baseline justify-between gap-12">
            <Text variant="overline" color="ink-muted" uppercase role="heading" aria-level={2}>
              {f.inThisList}
            </Text>
            {have ? (
              <Text size={13} weight="800">
                {have}
              </Text>
            ) : null}
          </View>
          <View role="list" className="rounded-xl bg-surface-card px-12">
            {rows.map((r) => (
              <View key={r.key} role="listitem">
                {r.node}
              </View>
            ))}
          </View>
        </View>
      )}
      {left > 0 ? <Link label={f.more(left)} tone="quiet" size={14} className="self-center" disabled={loadingMore || !online} aria-busy={loadingMore} onPress={onMore} /> : null}
      <View className="flex-row flex-wrap items-center justify-center gap-x-16 gap-y-4">
        <Link label={f.report} tone="quiet" size={14} underline onPress={onReport} />
        {onHide && list.maker ? <Link label={f.hide(list.maker)} tone="quiet" size={14} underline disabled={!online} onPress={onHide} /> : null}
      </View>
    </PushedScreen>
  );
}
