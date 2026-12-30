import { useRef, useState, type ReactNode, type RefObject } from 'react';
import type { HostInstance } from 'react-native';
import { BottomSheet, Button, ListGroup, ListRow, useSheetPresentation, type ListRowProps, type SheetPage } from '@cocon/ui';
import { isShareable, type ListEntry } from '../../lib/lists';
import { strings } from '../../strings';

const l = strings.lists;
export type MenuPage = 'share' | 'settings';

export interface ListMenuProps {
  /** The lists on screen: the menu goes when its list does. */
  entries: readonly ListEntry[];
  online: boolean;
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
}

/** A list row's ⋮ menu, on the Lists tab and in More recipes (spec 116 FR-006): what the row needs, and the menu itself. */
export function useListMenu({ entries, online, menuPage, onShare, onPin, onSettings, onDelete }: ListMenuProps): { row: (e: ListEntry) => Pick<ListRowProps, 'action' | 'onLongPress'>; sheet: ReactNode } {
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
  const open = menu ? (entries.find((e) => e.key === menu.key) ?? null) : null;

  const row = (e: ListEntry): Pick<ListRowProps, 'action' | 'onLongPress'> => ({
    action: {
      icon: 'more-vertical',
      accessibilityLabel: l.moreFor(e.name),
      onPress: (ev) => {
        anchor.current = ev.currentTarget as unknown as HostInstance;
        setMenu({ key: e.key, anchored: true, shown: true, page: null });
      },
      disabled: !online,
      expanded: menu?.key === e.key && menu.shown && menu.anchored && menuAs === 'popover',
    },
    onLongPress: online ? () => setMenu({ key: e.key, anchored: false, shown: true, page: null }) : undefined,
  });

  const sheet =
    open && menu ? (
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
    ) : null;
  return { row, sheet };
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
