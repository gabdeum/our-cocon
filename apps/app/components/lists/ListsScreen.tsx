import { useEffect, useEffectEvent, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Pressable, View, type HostInstance } from 'react-native';
import {
  announce,
  BottomSheet,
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
  useSheetPresentation,
  type SheetPage,
} from '@cocon/ui';
import type { ListFilter, Tracker } from '@cocon/schemas';
import type { ListPin, StoredList } from '@cocon/data';
import { arrangeLists, isShareable, listFilters, SEARCH_FROM, type GroceriesSummary, type ListEntry } from '../../lib/lists';
import { useOnline } from '../../lib/online';
import { useClock } from '../../lib/use-clock';
import { useFailureToast } from '../../lib/toast';
import type { Member } from '../../lib/session';
import { strings } from '../../strings';
import { OfflineBanner } from '../sync/OfflineBanner';

const l = strings.lists;
export type MenuPage = 'share' | 'settings';

/** FR-005: the search runs once typing pauses; `list_searched` once it has settled. */
export const LIST_SEARCH_DEBOUNCE_MS = 150;
export const LIST_SEARCH_TRACK_MS = 800;

export interface ListsScreenProps {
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
  onPin: (entry: ListEntry, pinned: boolean) => void;
  onShare: (entry: ListEntry) => void;
  onSettings: (entry: ListEntry) => void;
  onDelete: (entry: ListEntry) => void;
  /**
   * Share and List settings in the menu's place (BottomSheet README › Sheet to sheet): the sheet
   * for `page`, which closes the menu with `close`, or leaves for another screen with `leave` (the
   * menu closes first). Without it, `onShare` and `onSettings` open their own sheets.
   */
  menuPage?: (page: MenuPage, entry: ListEntry, ways: { close: () => void; leave: (go: () => void) => void }) => ReactNode;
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
  /** FR-004: "Find movie lists to follow", under the lists once the family has a movie list. */
  onFindFollow?: () => void;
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
  const menuAs = useSheetPresentation('menu');
  // The row's ⋮: its list, the page in its place, and whether it's showing (it stays mounted while
  // it goes, so what waits for it to be gone can run then: `after`).
  const [menu, setMenu] = useState<{ key: string; anchored: boolean; shown: boolean; page: MenuPage | null } | null>(null);
  const [after, setAfter] = useState<(() => void) | null>(null);
  const closeMenu = () => setMenu((m) => (m ? { ...m, shown: false } : m));
  const leaveMenu = (go: () => void) => {
    setAfter(() => go);
    closeMenu();
  };
  const anchor = useRef<HostInstance | null>(null);

  // FR-005: search and chips once the family has 6 lists, Groceries included.
  const tools = lists !== undefined && lists.length + 1 >= SEARCH_FROM;
  const filters = useMemo(() => listFilters(lists ?? [], shared), [lists, shared]);
  const activeFilter = tools && filters.includes(filter) ? filter : 'all';
  const arranged = useMemo(
    () => arrangeLists(lists ?? [], groceries, pins, { query: tools ? settled : '', filter: activeFilter, members, me, now, shared, gifts, titles, recipes, watched, followers }),
    [lists, groceries, pins, tools, settled, activeFilter, members, me, now, shared, gifts, titles, recipes, watched, followers],
  );

  // Once per settled search, never its text; a screen reader hears how many it found.
  const searched = useEffectEvent((search: string) => {
    const found = arranged.count?.lists ?? 0;
    tracker.track('list_searched', { results: found, filter: activeFilter });
    announce(found ? l.resultLine(found, arranged.count?.items ?? 0) : l.noMatch(search));
  });
  const tracked = useDebounced(settled, LIST_SEARCH_TRACK_MS - LIST_SEARCH_DEBOUNCE_MS);
  const loaded = lists !== undefined;
  useEffect(() => {
    if (tracked && loaded) searched(tracked);
  }, [tracked, loaded]);

  const all = arranged.sections.flatMap((s) => s.entries);
  const open = menu ? (all.find((e) => e.key === menu.key) ?? null) : null;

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
      action={{
        icon: 'more-vertical',
        accessibilityLabel: l.moreFor(e.name),
        onPress: (ev) => {
          anchor.current = ev.currentTarget as unknown as HostInstance;
          setMenu({ key: e.key, anchored: true, shown: true, page: null });
        },
        disabled: !online,
        expanded: menu?.key === e.key && menu.shown && menu.anchored && menuAs === 'popover',
      }}
      onLongPress={online ? () => setMenu({ key: e.key, anchored: false, shown: true, page: null }) : undefined}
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
      {arranged.count && arranged.count.lists > 0 ? (
        <Text variant="caption" weight="700" color="ink-muted">
          {l.resultLine(arranged.count.lists, arranged.count.items)}
        </Text>
      ) : null}
      {arranged.sections.length === 0 ? (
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
      {onFindFollow && !settled ? (
        <Pressable role="link" aria-label={`${l.follow.find}, ${l.follow.findHint}`} onPress={onFindFollow} className={cn('min-h-[64px] flex-row items-center gap-12 rounded-xl border-2 border-dashed border-line p-12 active:bg-surface-soft', focusRing)}>
          <IconTile icon="search" tone="honey" />
          <View className="min-w-0 flex-1">
            <Text size={16} weight="800">
              {l.follow.find}
            </Text>
            <Text size={13} weight="700" color="ink-muted">
              {l.follow.findHint}
            </Text>
          </View>
          <Icon name="chevron-right" size={18} color="inkMuted" />
        </Pressable>
      ) : null}
      {footer}
      {open && menu ? (
        <ListMenu
          entry={open}
          visible={menu.shown}
          anchorRef={menu.anchored ? anchor : undefined}
          onClose={closeMenu}
          onDismissed={() => {
            setMenu((m) => (m && !m.shown ? null : m));
            after?.();
            setAfter(null);
          }}
          page={
            menu.page && menuPage
              ? {
                  key: menu.page,
                  back: { label: strings.sheets.back, onPress: () => setMenu((m) => (m ? { ...m, page: null } : m)) },
                  node: menuPage(menu.page, open, { close: closeMenu, leave: leaveMenu }),
                }
              : undefined
          }
          onShare={() => {
            // Share and List settings take the menu's place, in the same sheet (sheet to sheet).
            if (menuPage) return setMenu((m) => (m ? { ...m, page: 'share' } : m));
            leaveMenu(() => onShare(open));
          }}
          onPin={() => {
            closeMenu();
            onPin(open, !open.pinned);
          }}
          onSettings={() => {
            if (menuPage) return setMenu((m) => (m ? { ...m, page: 'settings' } : m));
            leaveMenu(() => onSettings(open));
          }}
          onDelete={() => leaveMenu(() => onDelete(open))}
        />
      ) : null}
    </Screen>
  );
}

/**
 * FR-006: the row's ⋮ (the grocery row pattern): Share, Pin to top / Unpin, List settings, then
 * Delete list in red. Groceries: Share and Unpin only. Spec 106 FR-004: no Share on Only me lists.
 * Spec 112: a followed list has no Share, and Unfollow in place of Delete list.
 */
function ListMenu({
  entry,
  visible,
  anchorRef,
  page,
  onClose,
  onDismissed,
  onShare,
  onPin,
  onSettings,
  onDelete,
}: {
  entry: ListEntry;
  visible: boolean;
  anchorRef?: RefObject<HostInstance | null>;
  page?: SheetPage;
  onClose: () => void;
  onDismissed: () => void;
  onShare: () => void;
  onPin: () => void;
  onSettings: () => void;
  onDelete: () => void;
}) {
  const m = l.menu;
  const groceries = entry.kind === 'groceries';
  const followed = Boolean(entry.list?.follows_source);
  const shareable = groceries || (entry.list !== null && isShareable(entry.list));
  return (
    <BottomSheet visible={visible} kind="menu" anchorRef={anchorRef} onClose={onClose} onDismissed={onDismissed} page={page} title={entry.name} closeLabel={m.close}>
      <ListGroup>
        {shareable ? <ListRow title={m.share} leading={{ kind: 'icon', icon: 'share' }} trailing={{ kind: 'chevron' }} onPress={onShare} /> : null}
        <ListRow title={entry.pinned ? m.unpin : m.pin} leading={{ kind: 'icon', icon: 'pushpin' }} onPress={onPin} last={groceries} />
        {groceries ? null : <ListRow title={m.settings} leading={{ kind: 'icon', icon: 'settings' }} trailing={{ kind: 'chevron' }} onPress={onSettings} last />}
      </ListGroup>
      {groceries ? null : <Button label={followed ? l.follow.unfollow : m.delete} variant="danger" icon={followed ? undefined : 'trash'} block onPress={onDelete} />}
    </BottomSheet>
  );
}
