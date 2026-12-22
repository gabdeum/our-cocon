import { Pressable, useWindowDimensions, View } from 'react-native';
import { posterUrl, titleKey, type SourceListPage, type TitleDetails, type Tracker } from '@cocon/schemas';
import { Button, Icon, IconButton, Link, ListRowSkeleton, PosterTile, PushedScreen, Text, TopBarHeading, cn, focusRing, theme } from '@cocon/ui';
import { madeByLine, pageMeta, type InLists, type SourceFailure } from '../../lib/list-sources';
import { strings } from '../../strings';
import { OfflineBanner } from '../sync/OfflineBanner';
import { Poster } from './MovieList';

const f = strings.lists.follow;
const kinds = strings.lists.movies.kind;

export interface FollowPreviewProps {
  /** The list and its first titles; undefined while it loads. */
  page: SourceListPage | undefined;
  /** The titles shown so far (50 more at a time). */
  items: readonly TitleDetails[];
  /** How many are still to load ("+ {n} more"). */
  left: number;
  failure: SourceFailure | null;
  onRetry: () => void;
  /** Left out beside the column from 960. */
  onBack?: () => void;
  /** Titles the family already has, by `titleKey`. */
  inLists: InLists;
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
  /** From 960: the poster grid, in the panel beside the column. */
  wide?: boolean;
}

/** FR-014: 6 posters a row; fewer in a narrow panel, where they would be too small to read. */
export function gridColumns(windowWidth: number): number {
  const panel = windowWidth - theme.layout.rail - theme.layout.followList;
  return panel >= 640 ? 6 : panel >= 520 ? 4 : 3;
}

/**
 * A list before following it (spec 112 FR-005, OC-MovieListFollowPreview; from 960 the right side of
 * OC-MovieListsFollow-Wide): who made it, Follow and Make a copy, its titles with a + each, Report.
 */
export function FollowPreview({ page, items, left, failure, onRetry, onBack, inLists, followed, busy, loadingMore, online, now, tracker, onFollow, onCopy, onOpenFollowed, onAdd, onMore, onReport, wide }: FollowPreviewProps) {
  const { width } = useWindowDimensions();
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
  const have = inLists.size > 0 ? f.already(inLists.size) : null;
  const columns = gridColumns(width);

  const row = (t: TitleDetails, last: boolean) => {
    const mine = inLists.get(titleKey(t));
    return (
      <View key={titleKey(t)} role="listitem" className={cn('flex-row items-center gap-12 py-10', !last && 'border-b-[1.5px] border-line')}>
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
            {f.hint(list.maker ?? f.source[list.source])}
          </Text>
        </View>
      )}
      {wide ? (
        <View role="list" className="-mx-8 flex-row flex-wrap gap-y-16">
          {items.map((t) => (
            <View key={titleKey(t)} role="listitem" className="px-8" style={{ width: `${100 / columns}%` }}>
              <PosterTile title={t.title} sub={t.year ? String(t.year) : undefined} poster={t.poster_path ? posterUrl(t.poster_path, 'w342') : null} addLabel={f.addToLists(t.title)} disabled={!online} onAdd={() => onAdd(t)} />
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
            {items.map((t, i) => row(t, i === items.length - 1))}
          </View>
        </View>
      )}
      {left > 0 ? <Link label={f.more(left)} tone="quiet" size={14} className="self-center" disabled={loadingMore || !online} aria-busy={loadingMore} onPress={onMore} /> : null}
      <Link label={f.report} tone="quiet" size={14} underline className="self-center" onPress={onReport} />
    </PushedScreen>
  );
}
