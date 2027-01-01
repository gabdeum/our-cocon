import { useContext, useMemo, useRef, useState } from 'react';
import { Image, Pressable, View, type HostInstance } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import {
  arrangeTitles,
  isNewTitle,
  NO_TITLE_FILTERS,
  personHit,
  posterUrl,
  titleFilterCount,
  titleKey,
  watchSummaries,
  type TitleChip,
  type TitleFilters,
  type Tracker,
  type WatchSummary,
} from '@cocon/schemas';
import type { StoredList, StoredTitle, TitleWatch } from '@cocon/data';
import { Button, FilterButton, focusRing, IconButton, Pill, PillRow, PushedScreen, SearchField, Tag, Text, TopBarHeading, WatchedButton, cn, theme, useLayoutTier } from '@cocon/ui';
import { watchDay, yearsText } from '../../lib/movies';
import { useClock } from '../../lib/use-clock';
import { publicLine } from '../../lib/lists';
import { strings } from '../../strings';
import { OfflineBanner } from '../sync/OfflineBanner';
import { GuestEditLine, type GuestEdit } from './GuestEditLine';
import { MovieFiltersSheet } from './MovieFiltersSheet';

const c = strings.lists.classic;
const m = strings.lists.movies;

export interface MovieListProps {
  /** Undefined while it loads; null when it's gone (deleted, or someone else's Only me list). */
  list: StoredList | null | undefined;
  /** How many families follow it, when it's public (spec 115). */
  followers?: number;
  /** What a guest changed last through the link, with its Undo (spec 120). */
  guestEdit?: GuestEdit | null;
  /** Undefined while they load. */
  titles: readonly StoredTitle[] | undefined;
  /** The family's watches (FR-001: across lists). */
  watches: readonly TitleWatch[];
  failed?: boolean;
  onRetry?: () => void;
  /** Today, YYYY-MM-DD: "Watched today" and the greyed eye (FR-004). */
  today: string;
  /** The search to start with: a name tapped on a title page (FR-006). */
  initialQuery?: string;
  tracker: Tracker;
  online: boolean;
  /** Left out beside the Lists column from 960 (spec 105 FR-015). */
  onBack?: () => void;
  /** Family lists only (spec 106 FR-004). */
  onShare?: () => void;
  onSettings: () => void;
  /** Not on a followed list: its titles are its maker's (spec 112 FR-007). */
  onAdd: () => void;
  /** For "New in this list", 7 days from the sync that brought it (spec 112 FR-006). */
  now?: number;
  onOpen: (title: StoredTitle) => void;
  /** FR-004: the eye. Resolves true once saved, false when it couldn't be. */
  onMark: (title: StoredTitle) => Promise<boolean>;
}

/** The poster, 2:3 with radius 10, or the title's initial on a soft tile when TMDB has none. */
export function Poster({ path, title, width }: { path: string | null; title: string; width: number }) {
  const style = { width, height: Math.round((width * 3) / 2), borderRadius: width >= 100 ? 16 : 10 };
  if (path) return <Image source={{ uri: posterUrl(path, width > 100 ? 'w342' : 'w185') }} resizeMode="cover" aria-hidden style={style} className="bg-surface-soft" />;
  return (
    <View aria-hidden style={style} className="items-center justify-center bg-surface-soft">
      <Text size={width >= 100 ? 40 : 24} weight="900">
        {title.charAt(0).toUpperCase()}
      </Text>
    </View>
  );
}

/** FR-004: "Watched today · 4×", "Last watched Nov 14, 2026", or nothing when never watched. */
export function watchLabel(summary: WatchSummary | undefined, today: string): string | null {
  if (!summary?.last) return null;
  return summary.last === today ? m.watchedToday(summary.count) : m.lastWatched(watchDay(summary.last), summary.count);
}

/**
 * A Movies & series list (spec 109 FR-003, FR-004, FR-007, FR-008; OC-Movies, OC-Movies-Medium):
 * "Movies & series", the title, the search and Filters, the chips All · To watch · Series, then the
 * rows (poster, title, "{type} · {genre}", "With {cast}", the Watched eye), two columns from 600;
 * "Add a movie or series" fixed at the bottom. A followed list (spec 112 FR-007, OC-MovieListFollowed):
 * "Following · by {maker}", "Updates by itself", its new titles tagged; no Share, no Add.
 */
export function MovieList({ list, followers, guestEdit, titles, watches, failed, onRetry, today, initialQuery = '', tracker, online, onBack, onShare, onSettings, onAdd, now: fixedNow, onOpen, onMark }: MovieListProps) {
  const now = useClock(fixedNow);
  const { tier } = useLayoutTier();
  const bottomInset = useContext(SafeAreaInsetsContext)?.bottom ?? 0;
  const [chip, setChip] = useState<TitleChip>('all');
  const [query, setQuery] = useState(initialQuery);
  const [filters, setFilters] = useState<TitleFilters>(NO_TITLE_FILTERS);
  const [filtering, setFiltering] = useState(false);
  // Marked on this device and not yet back from the database: the eye greys at once (FR-004).
  const [marking, setMarking] = useState<ReadonlySet<string>>(new Set());
  const filtersRef = useRef<HostInstance>(null);
  const summaries = useMemo(() => watchSummaries(watches), [watches]);
  const shown = useMemo(() => arrangeTitles(titles ?? [], summaries, { chip, query, filters }), [titles, summaries, chip, query, filters]);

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

  const followed = list.follows_source !== null;
  const fresh = (titles ?? []).filter((t) => followed && isNewTitle(t.new_at, now)).length;
  const count = titleFilterCount(filters);
  const wide = tier !== 'compact';
  const columns = wide ? 2 : 1;
  const rows = Array.from({ length: Math.ceil(shown.length / columns) }, (_, i) => shown.slice(i * columns, i * columns + columns));

  const mark = (t: StoredTitle) => {
    const key = titleKey(t);
    setMarking((s) => new Set(s).add(key));
    void onMark(t)
      .then((ok) => {
        if (ok) tracker.track('title_watched', { from: 'row' });
      })
      .finally(() =>
      setMarking((s) => {
        const next = new Set(s);
        next.delete(key);
        return next;
      }),
    );
  };

  const row = (t: StoredTitle) => {
    const summary = summaries.get(titleKey(t));
    const done = summary?.last === today || marking.has(titleKey(t));
    const label = watchLabel(summary, today) ?? (marking.has(titleKey(t)) ? m.watchedToday((summary?.count ?? 0) + 1) : null);
    const hit = personHit(t, query);
    const cast = hit ?? t.top_cast.slice(0, 2).join(', ');
    return (
      <View className="flex-row items-center gap-12 rounded-xl bg-surface-card p-12">
        <Pressable role="link" onPress={() => onOpen(t)} className={cn('min-w-0 flex-1 flex-row gap-12 rounded-md', focusRing)}>
          <Poster path={t.poster_path} title={t.title} width={60} />
          <View className="min-w-0 flex-1 justify-center gap-4">
            <Text size={16} weight="900" numberOfLines={2}>
              {t.title}
            </Text>
            <Text size={13} weight="600" color="ink-muted" numberOfLines={1}>
              {m.meta(m.kind[t.kind], t.genres[0] ?? null)}
            </Text>
            {cast ? (
              <Text size={13} weight="600" color="ink-muted" numberOfLines={1}>
                {m.withCast(cast)}
              </Text>
            ) : null}
            {followed && isNewTitle(t.new_at, now) && !done ? <Tag label={strings.lists.follow.newTag} tone="honey" className="self-start" /> : null}
            {label ? <Tag label={label} tone="sage" className="self-start" /> : null}
          </View>
        </Pressable>
        <WatchedButton label={done ? m.alreadyToday : m.markWatched(t.title)} done={done} disabled={!online} onPress={() => mark(t)} />
      </View>
    );
  };

  return (
    <View className="flex-1 bg-surface-page">
      <PushedScreen topBar={{ back, title: list.name, titleMode: 'onScroll', actions }}>
        <View className="w-full gap-14 self-center" style={wide ? { maxWidth: theme.layout.listBody } : undefined}>
          <OfflineBanner screen="list" tracker={tracker} />
          <TopBarHeading className="gap-4">
            <Text variant="overline" color="ink-muted" uppercase>
              {followed ? strings.lists.follow.followingBy(list.follows_maker ?? strings.lists.follow.source[list.follows_source ?? 'trakt']) : m.eyebrow}
            </Text>
            <Text variant="displayLg" role="heading" aria-level={1}>
              {list.name}
            </Text>
            {followed ? (
              <Text size={14} weight="700" color="ink-muted">
                {[strings.lists.follow.updates, fresh > 0 ? strings.lists.follow.newThisWeek(fresh) : null].filter(Boolean).join(strings.lists.join)}
              </Text>
            ) : list.public ? (
              <Text size={14} weight="700" color="ink-muted">
                {publicLine(list, followers)}
              </Text>
            ) : null}
            {guestEdit ? <GuestEditLine edit={guestEdit} online={online} now={now} /> : null}
          </TopBarHeading>
          {titles && titles.length > 0 ? (
            <>
              <View className="flex-row items-center gap-8">
                <SearchField label={m.searchLabel} placeholder={m.searchPlaceholder} value={query} onChangeText={setQuery} autoCorrect={false} className="min-w-0 flex-1" />
                <View ref={filtersRef} collapsable={false}>
                  <FilterButton label={m.filters(count)} aria-expanded={filtering} onPress={() => setFiltering(true)} />
                </View>
              </View>
              <PillRow wrap={false}>
                {(['all', 'to_watch', 'series'] as const).map((k) => (
                  <Pill key={k} label={m.chips[k]} selected={chip === k} onPress={() => setChip(k)} />
                ))}
              </PillRow>
              {count > 0 || query.trim() ? (
                <Text size={13} weight="800" color="ink-muted" aria-live="polite">
                  {m.countLine(shown.length, yearsText(filters), filters.genres)}
                </Text>
              ) : null}
            </>
          ) : null}
          {titles === undefined ? (
            failed ? (
              <View className="gap-12">
                <Text color="ink-muted">{m.loadFailed}</Text>
                <Button label={m.retry} variant="soft" size="sm" icon="retry" onPress={onRetry} />
              </View>
            ) : (
              <View role="progressbar" aria-label={m.loading} aria-busy className="h-control-md" />
            )
          ) : titles.length === 0 ? (
            <View className="gap-6">
              <Text size={17} weight="900">
                {m.empty}
              </Text>
              {followed ? null : <Text color="ink-muted">{m.emptyBody}</Text>}
            </View>
          ) : shown.length === 0 ? (
            <View className="rounded-xl bg-surface-card px-16 py-24">
              <Text weight="600" color="ink-muted" align="center">
                {m.noMatch}
              </Text>
            </View>
          ) : (
            <View role="list" className="gap-10">
              {rows.map((r, i) => (
                <View key={i} className="flex-row gap-10">
                  {r.map((t) => (
                    <View key={t.id} role="listitem" className="min-w-0 flex-1">
                      {row(t)}
                    </View>
                  ))}
                  {r.length < columns ? <View className="flex-1" /> : null}
                </View>
              ))}
            </View>
          )}
        </View>
      </PushedScreen>
      {followed ? null : (
        <View className="bg-surface-page px-20 pt-12" style={{ paddingBottom: Math.max(12, bottomInset), boxShadow: theme.shadow.bar }}>
          <View className="w-full self-center" style={wide ? { maxWidth: theme.layout.listBody } : undefined}>
            <Button label={m.add} variant="ink" icon="plus" block onPress={onAdd} disabled={!online} />
          </View>
        </View>
      )}
      {filtering ? (
        <MovieFiltersSheet
          titles={titles ?? []}
          watches={summaries}
          chip={chip}
          query={query}
          filters={filters}
          anchorRef={filtersRef}
          onApply={(next) => {
            tracker.track('titles_filtered', { count: titleFilterCount(next) });
            setFilters(next);
            setFiltering(false);
          }}
          onClose={() => setFiltering(false)}
        />
      ) : null}
    </View>
  );
}
