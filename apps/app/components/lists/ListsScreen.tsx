import { useEffect, useEffectEvent, useMemo, useRef, useState, type ReactNode } from 'react';
import { Pressable, View, type HostInstance } from 'react-native';
import {
  announce,
  Button,
  ColumnScreen,
  cn,
  focusRing,
  Icon,
  IconTile,
  ListGroup,
  ListRow,
  ListRowSkeleton,
  Pill,
  PillRow,
  RowScroll,
  SearchField,
  TabHeader,
  TabScreen,
  Text,
  useLayoutTier,
} from '@cocon/ui';
import { PublicListType, type ListFilter, type Tracker } from '@cocon/schemas';
import type { JoinedList, ListPin, StoredList } from '@cocon/data';
import { arrangeLists, listFilters, SEARCH_FROM, type GroceriesSummary, type ListEntry } from '../../lib/lists';
import { joinedDetail, shownJoined } from '../../lib/joined-lists';
import { useOnline } from '../../lib/online';
import { useClock } from '../../lib/use-clock';
import { useFailureToast } from '../../lib/toast';
import type { Member } from '../../lib/session';
import { strings } from '../../strings';
import { OfflineBanner } from '../sync/OfflineBanner';
import { FindListsSheet } from './FindListsSheet';
import { useListMenu, type ListMenuProps } from './use-list-menu';

const l = strings.lists;
const NONE: readonly JoinedList[] = [];

/** FR-005: the search runs once typing pauses; `list_searched` once it has settled. */
export const LIST_SEARCH_DEBOUNCE_MS = 150;
export const LIST_SEARCH_TRACK_MS = 800;

export interface ListsScreenProps extends Omit<ListMenuProps, 'entries' | 'online'> {
  /** Undefined while the first load runs. */
  lists: StoredList[] | undefined;
  groceries: GroceriesSummary;
  pins: readonly ListPin[];
  members: readonly Member[];
  /** The signed-in person's user id. */
  me: string;
  tracker: Tracker;
  failed?: boolean;
  onRetry?: () => void;
  onOpen: (entry: ListEntry, from: 'tab' | 'search') => void;
  onNew: () => void;
  /** `column`: beside the open list from 960 (FR-015), the open one marked. */
  variant?: 'tab' | 'column';
  currentKey?: string;
  /** Spec 106: the keys of lists with a live share link (Groceries' too), for the "Shared" chip. */
  shared?: ReadonlySet<string>;
  /** Spec 107: each gift list's gift names, by list id. */
  gifts?: ReadonlyMap<string, readonly string[]>;
  /** Spec 109: each movie list's titles (with cast and director), by list id. */
  titles?: ReadonlyMap<string, readonly string[]>;
  /** Spec 114: each recipe list's recipe names, by list id. */
  recipes?: ReadonlyMap<string, readonly string[]>;
  /** Spec 112: how many of each followed list's titles are watched; how many families follow each public one. */
  watched?: ReadonlyMap<string, number>;
  followers?: Readonly<Record<string, number>>;
  /** Spec 120: lists other cocons share, added to this one. */
  joined?: readonly JoinedList[];
  onOpenJoined?: (list: JoinedList, from: 'tab' | 'search') => void;
  /** Spec 119: the row under the lists. `lists_row`: the filter had the kind; `question`: it was asked. */
  onFindFollow?: (kind: PublicListType, from: 'lists_row' | 'question') => void;
  now?: number;
  footer?: ReactNode;
}

function useDebounced<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

/** The Lists tab (spec 105 FR-004–FR-006; design/ui/OC-Lists.md). */
export function ListsScreen({
  lists,
  groceries,
  pins,
  members,
  me,
  tracker,
  failed,
  onRetry,
  onOpen,
  onNew,
  onPin,
  onShare,
  onSettings,
  onDelete,
  menuPage,
  variant = 'tab',
  currentKey,
  shared,
  gifts,
  titles,
  recipes,
  watched,
  followers,
  joined = NONE,
  onOpenJoined,
  onFindFollow,
  now: fixedNow,
  footer,
}: ListsScreenProps) {
  const now = useClock(fixedNow);
  const column = variant === 'column';
  const Screen = column ? ColumnScreen : TabScreen;
  const { tier } = useLayoutTier();
  const online = useOnline();
  useFailureToast(lists === undefined && failed && l.loadFailed, onRetry);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<ListFilter>('all');
  const debounced = useDebounced(query, LIST_SEARCH_DEBOUNCE_MS);
  const settled = (query === '' ? '' : debounced).trim();
  // FR-005: search and chips once the family has 6 lists, Groceries included.
  const tools = lists !== undefined && lists.length + joined.length + 1 >= SEARCH_FROM;
  const filters = useMemo(() => listFilters(lists ?? [], shared, joined), [lists, shared, joined]);
  const activeFilter = tools && filters.includes(filter) ? filter : 'all';
  const arranged = useMemo(
    () => arrangeLists(lists ?? [], groceries, pins, { query: tools ? settled : '', filter: activeFilter, members, me, now, shared, gifts, titles, recipes, watched, followers }),
    [lists, groceries, pins, tools, settled, activeFilter, members, me, now, shared, gifts, titles, recipes, watched, followers],
  );

  const others = useMemo(() => shownJoined(joined, activeFilter, tools ? settled : ''), [joined, activeFilter, tools, settled]);
  const matched = arranged.count ? { ...arranged.count, lists: arranged.count.lists + others.length } : null;

  // Once per settled search, never its text; a screen reader hears how many it found.
  const searched = useEffectEvent((search: string) => {
    const found = matched?.lists ?? 0;
    tracker.track('list_searched', { results: found, filter: activeFilter });
    announce(found ? l.resultLine(found, matched?.items ?? 0) : l.noMatch(search));
  });
  const tracked = useDebounced(settled, LIST_SEARCH_TRACK_MS - LIST_SEARCH_DEBOUNCE_MS);
  const loaded = lists !== undefined;
  useEffect(() => {
    if (tracked && loaded) searched(tracked);
  }, [tracked, loaded]);

  const all = arranged.sections.flatMap((s) => s.entries);
  const menu = useListMenu({ entries: all, online, menuPage, onShare, onPin, onSettings, onDelete });

  // Spec 119: filtered on a kind, its page at once; All and Shared ask which; notes are never public.
  const findRow = useRef<HostInstance>(null);
  const [asking, setAsking] = useState(false);
  const findKind = PublicListType.safeParse(activeFilter).data;
  const find = findKind ? { title: l.follow.findKind[findKind], hint: l.follow.findKindHint[findKind] } : { title: l.follow.find, hint: l.follow.findHint };

  const header = <TabHeader title={l.title} action={<Button label={l.new} accessibilityLabel={l.newA11y} variant="olive" size="sm" icon="plus" onPress={onNew} disabled={!online} />} />;

  if (lists === undefined) {
    return (
      <Screen header={column ? header : undefined}>
        {column ? null : header}
        <OfflineBanner screen="lists" tracker={tracker} />
        <View role="progressbar" aria-label={l.loading} aria-busy>
          <ListRowSkeleton count={3} />
        </View>
        {footer}
      </Screen>
    );
  }

  const row = (e: ListEntry, i: number, count: number) => (
    <ListRow
      key={e.key}
      title={e.name}
      sub={e.sub || undefined}
      leading={{ kind: 'list', list: e.kind }}
      hits={e.hits.length || e.more ? { lines: e.hits, more: e.more ? l.moreHits(e.more) : undefined } : undefined}
      selected={column && e.key === currentKey}
      compact={false}
      onPress={() => {
        if (column && e.key === currentKey) return;
        onOpen(e, settled ? 'search' : 'tab');
      }}
      {...menu.row(e)}
      last={i === count - 1}
    />
  );

  // FR-014: two columns of the same rows from 600 (not beside a list).
  const twoColumns = !column && tier !== 'compact';
  const group = (entries: ListEntry[]) => {
    if (!twoColumns || entries.length < 2) return <ListGroup>{entries.map((e, i) => row(e, i, entries.length))}</ListGroup>;
    const half = Math.ceil(entries.length / 2);
    const cols = [entries.slice(0, half), entries.slice(half)];
    return (
      <View className="flex-row items-start gap-12">
        {cols.map((c, ci) => (
          <View key={ci} className="min-w-0 flex-1">
            <ListGroup>{c.map((e, i) => row(e, i, c.length))}</ListGroup>
          </View>
        ))}
      </View>
    );
  };

  const searchTools = tools ? (
    <>
      <SearchField
        label={l.searchLabel}
        placeholder={tier === 'compact' ? l.searchPlaceholder : l.searchPlaceholderWide}
        hint={l.searchHint}
        value={query}
        onChangeText={setQuery}
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="search"
      />
      {filters.length > 1 ? (
        <RowScroll keyboardShouldPersistTaps="handled">
          <PillRow wrap={false}>
            {filters.map((f) => (
              <Pill key={f} label={l.filters[f]} selected={f === activeFilter} onPress={() => setFilter(f)} />
            ))}
          </PillRow>
        </RowScroll>
      ) : null}
    </>
  ) : undefined;

  // A tab screen shows `header` only above `pinned`; without search the title is its first child.
  const inBody = !column && !searchTools;
  return (
    <Screen header={inBody ? undefined : header} pinned={searchTools}>
      {inBody ? header : null}
      <OfflineBanner screen="lists" tracker={tracker} />
      {matched && matched.lists > 0 ? (
        <Text variant="caption" weight="700" color="ink-muted">
          {l.resultLine(matched.lists, matched.items)}
        </Text>
      ) : null}
      {arranged.sections.length === 0 && others.length === 0 ? (
        <View className="gap-12">
          <Text size={16} weight="700" color="ink-muted">
            {l.noMatch(settled)}
          </Text>
          <Button
            label={l.clearSearch}
            variant="soft"
            size="sm"
            onPress={() => {
              setQuery('');
              setFilter('all');
            }}
          />
        </View>
      ) : (
        arranged.sections.map((s, i) => (
          <View key={s.title || i} className="gap-6">
            {s.title ? (
              <Text variant="overline" color="ink-muted" uppercase role="heading">
                {s.title}
              </Text>
            ) : null}
            {group(s.entries)}
          </View>
        ))
      )}
      {others.length > 0 ? (
        <View className="gap-6">
          <Text variant="overline" color="ink-muted" uppercase role="heading">
            {l.sharedWithUs}
          </Text>
          <ListGroup>
            {others.map((j, i) => (
              <ListRow
                key={j.id}
                title={j.name}
                sub={joinedDetail(j)}
                leading={{ kind: 'list', list: j.type }}
                selected={column && j.id === currentKey}
                compact={false}
                onPress={() => {
                  if (column && j.id === currentKey) return;
                  onOpenJoined?.(j, settled ? 'search' : 'tab');
                }}
                last={i === others.length - 1}
              />
            ))}
          </ListGroup>
        </View>
      ) : null}
      {onFindFollow && !settled && activeFilter !== 'classic' ? (
        <Pressable
          ref={findRow}
          role={findKind ? 'link' : 'button'}
          aria-label={`${find.title}, ${find.hint}`}
          aria-expanded={findKind ? undefined : asking}
          onPress={() => (findKind ? onFindFollow(findKind, 'lists_row') : setAsking(true))}
          className={cn('min-h-[64px] flex-row items-center gap-12 rounded-xl border-2 border-dashed border-line p-12 active:bg-surface-soft', focusRing)}
        >
          <IconTile icon="search" tone="honey" />
          <View className="min-w-0 flex-1">
            <Text size={16} weight="800">
              {find.title}
            </Text>
            <Text size={13} weight="700" color="ink-muted">
              {find.hint}
            </Text>
          </View>
          <Icon name="chevron-right" size={18} color="inkMuted" />
        </Pressable>
      ) : null}
      {footer}
      {menu.sheet}
      {onFindFollow ? <FindListsSheet visible={asking} rowRef={findRow} onClose={() => setAsking(false)} onPick={(kind) => onFindFollow(kind, 'question')} /> : null}
    </Screen>
  );
}
