import { useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { LIST_QUERY_MAX, posterUrl, type BrowseResult, type ListSource, type SearchListsResult, type SourceList, type Tracker } from '@cocon/schemas';
import { Button, ColumnScreen, IconButton, Lead, ListCard, ListRowSkeleton, Pill, PillRow, PushedScreen, RowScroll, SearchField, Text, TopBarHeading, theme, useLayoutTier } from '@cocon/ui';
import { cardMeta, type SourceFailure } from '../../lib/list-sources';
import { strings } from '../../strings';
import { OfflineBanner } from '../sync/OfflineBanner';

const f = strings.lists.follow;

type SourceChip = 'all' | ListSource;

export interface FollowListsProps {
  /** The season's and the week's lists; undefined while they load. */
  browse: BrowseResult | undefined;
  browseFailed: SourceFailure | null;
  onRetry: () => void;
  query: string;
  onQuery: (query: string) => void;
  /** What the settled search found; undefined while it runs. Ignored without a query. */
  found: { query: string; result: SearchListsResult } | undefined;
  searchFailed: SourceFailure | null;
  /** Whether the family follows it ("Following"). */
  isFollowed: (list: SourceList) => boolean;
  onOpen: (list: SourceList) => void;
  onBack: () => void;
  tracker: Tracker;
  /** `column`: beside the open list from 960, the open one outlined. */
  variant?: 'page' | 'column';
  current?: Pick<SourceList, 'source' | 'ref'> | null;
}

/**
 * Lists to follow (spec 112 FR-003, FR-014; OC-MovieListsFollow, -Medium, -Wide): the search, the
 * chips All · Cocon families · Trakt, For the season (sideways on the phone, two columns from 600)
 * and Popular this week.
 */
export function FollowLists({ browse, browseFailed, onRetry, query, onQuery, found, searchFailed, isFollowed, onOpen, onBack, tracker, variant = 'page', current }: FollowListsProps) {
  const { tier } = useLayoutTier();
  const column = variant === 'column';
  const twoColumns = !column && tier !== 'compact';
  const [chip, setChip] = useState<SourceChip>('all');
  const searching = query.trim() !== '';
  const shown = searching ? (found ? { season: [], popular: found.result.lists, trakt: found.result.trakt } : undefined) : browse;
  const failure = searching ? searchFailed : browseFailed;
  const keep = (lists: readonly SourceList[]) => lists.filter((l) => chip === 'all' || l.source === chip);
  const season = keep(shown?.season ?? []);
  // A list shows once: a seasonal one isn't repeated under Popular.
  const popular = keep(shown?.popular ?? []).filter((l) => !season.some((x) => x.source === l.source && x.ref === l.ref));

  const card = (l: SourceList, layout: 'tile' | 'row' | 'compact', width?: number) => (
    <ListCard
      name={l.name}
      {...cardMeta(l)}
      posters={l.posters.map((p) => posterUrl(p, 'w185'))}
      tag={isFollowed(l) ? f.following : undefined}
      layout={layout}
      width={width}
      selected={column && current?.source === l.source && current.ref === l.ref}
      onPress={() => onOpen(l)}
    />
  );
  const key = (l: SourceList) => `${l.source}:${l.ref}`;
  const grid = (lists: readonly SourceList[], layout: 'tile' | 'compact', gap: string) => (
    <View role="list" className={gap}>
      {Array.from({ length: Math.ceil(lists.length / 2) }, (_, i) => lists.slice(i * 2, i * 2 + 2)).map((pair, i) => (
        <View key={i} className="flex-row items-start gap-14">
          {pair.map((l) => (
            <View key={key(l)} role="listitem" className="min-w-0 flex-1">
              {card(l, layout)}
            </View>
          ))}
          {pair.length < 2 ? <View className="flex-1" /> : null}
        </View>
      ))}
    </View>
  );
  const stack = (lists: readonly SourceList[], layout: 'row' | 'compact') => (
    <View role="list" className="gap-10">
      {lists.map((l) => (
        <View key={key(l)} role="listitem">
          {card(l, layout)}
        </View>
      ))}
    </View>
  );
  const section = (title: string, node: ReactNode) => (
    <View className="gap-10">
      <Text variant="overline" color="ink-muted" uppercase role="heading" aria-level={2}>
        {title}
      </Text>
      {node}
    </View>
  );

  const search = (
    <SearchField
      label={f.searchLabel}
      placeholder={column ? f.searchPlaceholderShort : f.searchPlaceholder}
      value={query}
      onChangeText={onQuery}
      maxLength={LIST_QUERY_MAX}
      autoCorrect={false}
      autoCapitalize="none"
      returnKeyType="search"
    />
  );
  const chips = (
    <View role="group" aria-label={f.sourcesLabel}>
      <PillRow wrap={false}>
        {(['all', 'cocon', 'trakt'] as const).map((k) => (
          <Pill key={k} label={f.sources[k]} selected={chip === k} onPress={() => setChip(k)} />
        ))}
      </PillRow>
    </View>
  );

  const body = failure ? (
    <View className="items-start gap-12">
      <Text color="ink-muted" aria-live="polite">
        {failure === 'too_many' ? f.tooMany : f.loadFailed}
      </Text>
      <Button label={f.retry} variant="soft" size="sm" icon="retry" onPress={onRetry} />
    </View>
  ) : shown === undefined ? (
    <View role="progressbar" aria-label={f.loading} aria-busy>
      <ListRowSkeleton count={4} />
    </View>
  ) : (
    <>
      {!shown.trakt && chip !== 'cocon' ? (
        <Text size={14} weight="700" color="warn" aria-live="polite">
          {f.traktDown}
        </Text>
      ) : null}
      {season.length > 0
        ? section(
            f.season,
            column ? (
              stack(season, 'compact')
            ) : twoColumns ? (
              grid(season, 'tile', 'gap-14')
            ) : (
              // Runs off the screen's right edge.
              <RowScroll className="-mx-20" contentContainerClassName="px-20">
                <View role="list" className="flex-row gap-12">
                  {season.map((l) => (
                    <View key={key(l)} role="listitem">
                      {card(l, 'tile', theme.layout.listCard)}
                    </View>
                  ))}
                </View>
              </RowScroll>
            ),
          )
        : null}
      {popular.length > 0 ? section(searching ? f.results : f.popular, twoColumns ? grid(popular, 'compact', 'gap-10') : stack(popular, column ? 'compact' : 'row')) : null}
      {season.length + popular.length === 0 && (shown.trakt || chip === 'cocon') ? (
        <Text size={16} weight="700" color="ink-muted" aria-live="polite">
          {searching ? f.noResults(query.trim()) : f.empty}
        </Text>
      ) : null}
      <Text size={13} weight="600" color="ink-muted" align="center">
        {f.footer}
      </Text>
    </>
  );

  if (column) {
    return (
      <ColumnScreen
        header={
          <View className="flex-row items-center gap-12">
            <IconButton icon="back" label={f.back} variant="round" onPress={onBack} />
            <Text variant="displayLg" role="heading" aria-level={1} className="min-w-0 flex-1">
              {f.title}
            </Text>
          </View>
        }
        pinned={
          <>
            {search}
            {chips}
          </>
        }
      >
        <OfflineBanner screen="lists" tracker={tracker} />
        <View className="gap-14">{body}</View>
      </ColumnScreen>
    );
  }
  return (
    <PushedScreen topBar={{ back: { label: f.back, onPress: onBack }, title: f.title, titleMode: 'onScroll' }}>
      <OfflineBanner screen="lists" tracker={tracker} />
      <TopBarHeading className="gap-6">
        <Text variant="overline" color="ink-muted" uppercase>
          {strings.lists.movies.eyebrow}
        </Text>
        <Text variant="displayLg" role="heading" aria-level={1}>
          {f.title}
        </Text>
        <Lead>{f.intro}</Lead>
      </TopBarHeading>
      {search}
      {chips}
      {body}
    </PushedScreen>
  );
}
